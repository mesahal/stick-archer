import type { Page } from '@playwright/test';

/**
 * The admin page imports Firebase from gstatic.com and signs in through a Google popup, so the specs
 * replace those three modules with small stand-ins: a user that is signed in (or not) and a callable
 * that answers from fixtures. Nothing reaches a real project or an emulator. The page code itself
 * (site/admin.js) is the real file. The emulator-backed run is in functions/test/admin*.test.ts.
 */
export type Fixtures = Record<string, unknown | ((args: any) => unknown)>;

const APP = `export const initializeApp = () => ({});`;
const AUTH = `
export const getAuth = () => ({});
export const connectAuthEmulator = () => {};
export class GoogleAuthProvider {}
let cb = null;
const user = () => (window.__stub.signedIn ? { email: window.__stub.email, getIdToken: async () => 't' } : null);
export const onAuthStateChanged = (_a, fn) => { cb = fn; window.__stub.fire = () => cb(user()); setTimeout(() => cb(user()), 0); return () => {}; };
export const signInWithPopup = async () => { window.__stub.signedIn = true; window.__stub.fire(); return {}; };
export const signOut = async () => { window.__stub.signedIn = false; window.__stub.fire(); };
`;
const FUNCTIONS = `
export const getFunctions = () => ({});
export const connectFunctionsEmulator = () => {};
export const httpsCallable = () => async ({ action, args }) => {
  window.__stub.calls.push({ action, args });
  const f = window.__stub.fixtures[action];
  if (f === undefined) { const e = new Error('no fixture for ' + action); e.code = 'functions/not-found'; throw e; }
  const data = typeof f === 'function' ? f(args) : f;
  if (data instanceof Error) throw data;
  return { data };
};
`;

export const DEFAULTS: Fixtures = {
  whoami: { email: 'owner@example.com', role: 'owner' },
  'stats.range': { days: [] },
  'bots.tells': { rows: [], byTell: {}, total: 0 },
  'players.list': { rows: [], total: 0, next: null },
  'bans.list': { rows: [] },
  'audit.list': { rows: [] },
  'matches.list': { rows: [], next: null },
  'purchases.list': { rows: [], names: {}, next: null },
  'leaderboard.get': { rows: [], week: '2026-W51', weeks: ['2026-W51'] },
};

export async function openAdmin(page: Page, opts: { signedIn?: boolean; role?: 'owner' | 'support'; fixtures?: Fixtures } = {}) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const fixtures = { ...DEFAULTS, whoami: { email: `${opts.role ?? 'owner'}@example.com`, role: opts.role ?? 'owner' }, ...(opts.fixtures ?? {}) };
  await page.route('https://www.gstatic.com/firebasejs/**', (route) => {
    const url = route.request().url();
    const body = url.includes('firebase-app') ? APP : url.includes('firebase-auth') ? AUTH : FUNCTIONS;
    return route.fulfill({ contentType: 'text/javascript', body });
  });
  await page.addInitScript(
    ({ signedIn, email, keys }) => {
      (window as any).__stub = { signedIn, email, calls: [], fixtures: {} as Record<string, unknown> };
      void keys;
    },
    { signedIn: opts.signedIn ?? true, email: `${opts.role ?? 'owner'}@example.com`, keys: Object.keys(fixtures) },
  );
  // Functions can't cross into the page, so fixtures are rebuilt there from JSON (a function fixture is a string body).
  await page.addInitScript((json) => {
    const raw = JSON.parse(json) as Record<string, { v?: unknown; fn?: string; err?: string }>;
    for (const [k, x] of Object.entries(raw)) {
      (window as any).__stub.fixtures[k] = x.fn ? new Function('args', x.fn) : x.err ? () => Object.assign(new Error(x.err), { code: 'functions/permission-denied' }) : x.v;
    }
  }, JSON.stringify(Object.fromEntries(Object.entries(fixtures).map(([k, v]) => [k, typeof v === 'function' ? { fn: `return (${v.toString()})(args)` } : { v }]))));
  await page.goto('http://localhost:5198/admin');
  return { errors, calls: () => page.evaluate(() => (window as any).__stub.calls as { action: string; args: any }[]) };
}
