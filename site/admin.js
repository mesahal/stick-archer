// Admin panel UI. All authority lives in the `admin` Cloud Function (functions/src/admin.ts): it checks the
// admin claim, caps and audits every write. This page only calls it. Everything shown from the server
// is set with textContent, never innerHTML, because player names are untrusted.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-functions.js';

const local = ['localhost', '127.0.0.1'].includes(location.hostname);
// Deployed: Hosting serves the project's public web config. Local: the emulators, no real project.
const cfg = local ? { apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: 'demo-admin', authDomain: 'demo-stick-archer.firebaseapp.com' } : await (await fetch('/__/firebase/init.json')).json();
const app = initializeApp(cfg);
const auth = getAuth(app);
const fns = getFunctions(app, 'asia-south1');
if (local) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);
}
const callable = httpsCallable(fns, 'admin');
const provider = new GoogleAuthProvider();

const $ = (id) => document.getElementById(id);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
const fmt = (ms) => (ms ? new Date(ms).toLocaleString() : '—');
const short = (s) => (typeof s === 'string' && s.length > 14 ? `${s.slice(0, 6)}…${s.slice(-4)}` : s ?? '—');

function say(text, kind = 'ok') {
  const m = $('msg');
  m.replaceChildren(text ? h('p', { class: kind }, text) : '');
}

/** Calls the admin function; a stale sign-in is renewed once with a Google popup, then retried. */
async function call(action, args) {
  try {
    return (await callable({ action, args })).data;
  } catch (e) {
    if (e?.code === 'functions/failed-precondition' && /Sign in again/.test(e.message)) {
      await signInWithPopup(auth, provider);
      return (await callable({ action, args })).data;
    }
    throw e;
  }
}
/** Runs a button action: shows the server's answer (or its refusal) in the message line. */
async function act(fn, okText) {
  // okText null = a quiet reload after another action: leave that action's message on screen.
  if (okText !== null) say('');
  try {
    const r = await fn();
    if (r && r.ok === false) say(r.reason ?? 'Refused', 'err');
    else if (okText !== null) say(okText, 'ok');
    return r;
  } catch (e) {
    say(e?.message ?? String(e), 'err');
    return null;
  }
}

// ── tabs ──────────────────────────────────────────────────────────────────────
const ALL_TABS = { players: 'Players', dashboard: 'Dashboard', config: 'Config', audit: 'Audit log' };
// The server enforces the role; the page just doesn't offer what the support role would be refused.
let role = 'owner';
const owner = () => role === 'owner';
const tabs = () => Object.fromEntries(Object.entries(ALL_TABS).filter(([k]) => owner() || k !== 'config'));
let tab = 'players';
function drawTabs() {
  $('tabs').replaceChildren(...Object.entries(tabs()).map(([k, label]) => h('button', { class: k === tab ? 'on' : '', onclick: () => { tab = k; say(''); drawTabs(); show(); } }, label)));
}
function show() {
  const v = $('view');
  v.replaceChildren();
  if (tab === 'players') playersTab(v);
  else if (tab === 'dashboard') dashboardTab(v);
  else if (tab === 'config') configTab(v);
  else auditTab(v);
}

// ── players ───────────────────────────────────────────────────────────────────
function playersTab(v) {
  const q = h('input', { class: 'grow', placeholder: 'email, uid, or exact display name', 'aria-label': 'Find a player' });
  const out = h('div');
  const find = async (query, quiet = false) => {
    const r = await act(() => call('players.find', { query }), quiet ? null : '');
    if (!r) return;
    out.replaceChildren();
    if (r.ok === false) return;
    if (r.candidates) out.append(h('div', { class: 'card' }, h('p', null, 'Several players have that name:'), r.candidates.map((c) => h('div', null, h('button', { onclick: () => find(c.uid) }, c.displayName), ' ', h('code', null, c.uid)))));
    else out.append(playerCard(r.player, () => find(r.player.uid, true)));
  };
  q.addEventListener('keydown', (e) => e.key === 'Enter' && q.value.trim() && find(q.value.trim()));
  v.append(h('div', { class: 'row' }, q, h('button', { class: 'primary', onclick: () => q.value.trim() && find(q.value.trim()) }, 'Find')), out);
}

const table = (rows) => h('table', null, h('tbody', null, rows.map(([k, val]) => h('tr', null, h('td', { class: 'k' }, k), h('td', null, val)))));

function playerCard(p, reload) {
  const e = p.economy;
  const a = p.auth;
  const reason = h('input', { class: 'grow', placeholder: 'Reason (required, saved in the audit log)', 'aria-label': 'Reason' });
  const run = (action, args, okText) => act(async () => { const r = await call(action, { uid: p.uid, reason: reason.value, ...args }); if (r?.ok !== false) setTimeout(reload, 0); return r; }, okText);
  const amount = h('input', { type: 'number', step: '1', value: '100', style: 'width:110px', 'aria-label': 'Amount' });
  const kind = h('select', { 'aria-label': 'Currency' }, h('option', { value: 'coins' }, 'coins'), h('option', { value: 'gems' }, 'gems'));
  const days = h('input', { type: 'number', min: '1', max: '90', value: '7', style: 'width:80px', 'aria-label': 'Flag days' });
  return h('div', null,
    h('div', { class: 'card' },
      h('h2', { style: 'margin-top:0' }, p.profile?.displayName || a?.displayName || 'Player', ' ', p.ban ? h('span', { class: 'tag bad' }, 'banned') : null, ' ', p.flag || e?.flag ? h('span', { class: 'tag bad' }, 'flagged') : null),
      table([
        ['uid', h('code', null, p.uid)],
        ['email', a?.email ?? '—'],
        ['sign-in', (a?.providers ?? []).join(', ') || 'none'],
        ['created / last seen', `${a?.created ?? '—'} / ${a?.lastSignIn ?? '—'}`],
        ['country', p.profile?.country || '—'],
        ['device', p.device ? `${short(p.device.device)} (${fmt(p.device.at)})` : '—'],
      ])),
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Economy'),
      e ? table([
        ['coins / gems', `${e.coins} / ${e.gems}`],
        ['level / xp', `${e.level} / ${e.xp}`],
        ['wins / losses', `${e.wins} / ${e.losses}`],
        ['archer', e.character],
        ['held wins', e.pendingWins],
        ['cheat flag', e.flag ? `${e.flag.reason} until ${fmt(e.flag.until)}` : 'none'],
        ['last integrity', e.lastIntegrity ? `${e.lastIntegrity.verdict} ${fmt(e.lastIntegrity.at)}` : '—'],
        ['save version', e.version],
      ]) : h('p', { class: 'muted' }, 'No economy save yet.'),
      p.integrity ? h('p', { class: 'muted' }, `Integrity log: ${JSON.stringify(p.integrity)}`) : null,
      p.ban ? h('p', { class: 'err' }, `Banned ${fmt(p.ban.at)}: ${p.ban.reason}`) : null),
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Actions'),
      h('div', { class: 'row' }, reason),
      h('div', { class: 'row' }, kind, amount,
        h('button', { onclick: () => run('players.grant', { kind: kind.value, amount: Number(amount.value) }, 'Balance changed') }, 'Grant (negative takes away)')),
      h('div', { class: 'row' }, days, h('span', { class: 'muted' }, 'days'),
        h('button', { onclick: () => run('players.setFlag', { days: Number(days.value) }, 'Flag set') }, 'Set cheat flag'),
        h('button', { onclick: () => run('players.clearFlag', {}, 'Flag cleared') }, 'Clear flag')),
      !owner() ? null : h('div', { class: 'row' },
        h('button', { disabled: !e?.device && !p.device, onclick: () => confirm('Release the device lock? The next device to open the game takes the account; nobody is signed out now.') && run('players.resetDevice', {}, 'Device lock released') }, 'Reset device lock'),
        h('span', { class: 'muted' }, 'For a player stuck on "playing on another device".')),
      h('div', { class: 'row' },
        !owner() ? null : p.ban
          ? h('button', { onclick: () => run('players.unban', {}, 'Unbanned') }, 'Unban')
          : h('button', { class: 'danger', onclick: () => confirm('Ban this account? They cannot use the economy or join online matches.') && run('players.ban', {}, 'Banned') }, 'Ban'),
        h('button', { onclick: reload }, 'Refresh'))),
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Online matches'),
      p.matches.length
        ? h('table', null, h('thead', null, h('tr', null, ['When', 'Match', 'Mode', 'Players', 'Result', 'Paid', 'Reports'].map((t) => h('th', null, t)))),
          h('tbody', null, p.matches.map((m) => h('tr', null,
            h('td', null, fmt(m.when)), h('td', null, h('code', null, short(m.id))), h('td', null, m.mode || '—'), h('td', null, m.players.map(short).join(' vs ')),
            h('td', null, matchResult(m)),
            h('td', null, Object.entries(m.payouts).map(([u, o]) => `${short(u)}: ${o.verdict} ${o.coins}c ${o.xp}xp`).join(' | ') || '—'),
            h('td', null, Object.entries(m.reports).map(([u, r]) => `${short(u)}: ${r.conceded ? 'conceded' : r.won ? 'won' : 'lost'} ${JSON.stringify(r.scores ?? '')}`).join(' | ') || 'none yet')))))
        : h('p', { class: 'muted' }, 'No online matches recorded.')),
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Purchases'),
      p.purchases.length
        ? table(p.purchases.map((x) => [fmt(x.createdAt), `${x.productId} ${x.voidedAt ? `(voided ${fmt(x.voidedAt)})` : ''} ${x.token}`]))
        : h('p', { class: 'muted' }, 'None.')));
}

/** Winner and how the match ended; old records (before match logging) have neither. */
function matchResult(m) {
  if (!m.decided) return m.endedAt ? 'ended' : 'open / unrecorded';
  return `${m.winner ? `${short(m.winner)} won` : 'disputed'} (${m.reason || '—'})`;
}

// ── config ────────────────────────────────────────────────────────────────────
async function configTab(v) {
  v.append(h('p', { class: 'muted' }, 'Loading…'));
  let c;
  try {
    c = await call('config.get');
  } catch (e) {
    v.replaceChildren(h('p', { class: 'err' }, e.message));
    return;
  }
  const ads = c.effective.ads;
  const ac = c.effective.anticheat;
  const lines = (a) => a.join('\n');
  const split = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  const live = h('input', { type: 'checkbox', ...(ads.live ? { checked: true } : {}) });
  const uids = h('textarea', { 'aria-label': 'Tester uids' });
  uids.value = lines(ads.testUids);
  const devs = h('textarea', { 'aria-label': 'Tester devices' });
  devs.value = lines(ads.testDevices);
  const adsReason = h('input', { class: 'wide', placeholder: 'Reason (required)', 'aria-label': 'Reason for ads change' });
  const confirmBox = h('input', { placeholder: 'GO LIVE', style: 'width:140px', 'aria-label': 'Typed confirmation' });
  const sel = (opts, cur, label) => { const s = h('select', { 'aria-label': label }, opts.map((o) => h('option', { value: o }, o))); s.value = cur; return s; };
  const integ = sel(['off', 'log', 'enforce'], ac.integrity, 'Integrity');
  const detect = sel(['log', 'enforce'], ac.detect, 'Detect');
  const pair = h('input', { type: 'number', min: '1', max: '100', value: String(ac.pairLimit), style: 'width:90px', 'aria-label': 'Pair limit' });
  const acReason = h('input', { class: 'wide', placeholder: 'Reason (required)', 'aria-label': 'Reason for anti-cheat change' });
  const save = (doc, value, reason, extra) => act(() => call('config.set', { doc, value, reason: reason.value, ...extra }), 'Saved');
  v.replaceChildren(
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Rewarded ads (config/ads)'),
      h('p', { class: 'muted' }, 'Test ads are shown until live is on. Accounts in "tester uids" always get test ads, even when live is on.'),
      h('div', { class: 'row' }, h('label', null, live, ' live ads')),
      ads.live && !ads.testUids.length ? h('p', { class: 'warn' }, 'Live with no testers listed.') : null,
      h('p', { class: 'muted' }, 'Tester uids (one per line)'), uids,
      h('p', { class: 'muted' }, 'Tester device ids (one per line)'), devs,
      h('div', { class: 'row' }, adsReason),
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'To turn live on, type GO LIVE:'), confirmBox,
        h('button', { class: 'primary', onclick: () => save('ads', { live: live.checked, testUids: split(uids.value), testDevices: split(devs.value) }, adsReason, { confirm: confirmBox.value }) }, 'Save ads config'))),
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Anti-cheat (config/anticheat)'),
      h('div', { class: 'row' }, h('label', null, 'Play Integrity ', integ), h('label', null, 'Cheat detection ', detect), h('label', null, 'Paid matches per opponent per day ', pair)),
      integ.value === 'enforce' ? h('p', { class: 'warn' }, 'Enforce cuts rewards to XP only for devices that fail Play Integrity.') : null,
      h('div', { class: 'row' }, acReason),
      h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => save('anticheat', { integrity: integ.value, detect: detect.value, pairLimit: Number(pair.value) }, acReason) }, 'Save anti-cheat config'))),
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Billing (read only)'), h('code', null, JSON.stringify(c.raw.billing))));
}

// ── dashboard ─────────────────────────────────────────────────────────────────
const SVG = 'http://www.w3.org/2000/svg';
/** A plain polyline sparkline (no chart library); values are numbers from our own rollup. */
function spark(values) {
  const w = 160, hgt = 36, max = Math.max(1, ...values), step = values.length > 1 ? w / (values.length - 1) : 0;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
  svg.setAttribute('width', '160');
  svg.setAttribute('height', '36');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `trend, latest ${values[values.length - 1] ?? 0}`);
  const line = document.createElementNS(SVG, 'polyline');
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', '#ffb020');
  line.setAttribute('stroke-width', '2');
  line.setAttribute('points', values.map((x, i) => `${(i * step).toFixed(1)},${(hgt - 3 - (x / max) * (hgt - 6)).toFixed(1)}`).join(' '));
  svg.append(line);
  return svg;
}
const DASH = [
  ['Online matches', (d) => d.matches.online], ['Friend duels', (d) => d.matches.friend], ['New accounts', (d) => d.newAccounts], ['Active players', (d) => d.activePlayers],
  ['New cheat flags', (d) => d.flagsNew], ['New bans', (d) => d.bansNew], ['Purchases', (d) => d.purchases], ['Coins paid by online matches', (d) => d.onlineCoinsPaid],
];
async function dashboardTab(v) {
  v.append(h('p', { class: 'muted' }, 'Loading…'));
  try {
    const { days } = await call('stats.range', { days: 30 });
    const day = h('input', { type: 'date', 'aria-label': 'Day to fill in' });
    const why = h('input', { class: 'grow', placeholder: 'Reason (saved in the audit log)', 'aria-label': 'Reason' });
    v.replaceChildren(
      h('p', { class: 'muted' }, 'One row per UTC day, written by the nightly job. Flags and bans totals are as of that run. Crashes, retention and revenue are in the Firebase console (Analytics, Crashlytics, Play Console).'),
      days.length
        ? h('div', null,
          h('div', { class: 'row' }, DASH.map(([label, f]) => h('div', { class: 'card', style: 'margin:0' }, h('div', { class: 'muted' }, label), h('div', null, h('b', null, String(f(days[days.length - 1])))), spark(days.map(f))))),
          h('div', { style: 'overflow-x:auto' }, h('table', null, h('thead', null, h('tr', null, ['Day', ...DASH.map((x) => x[0]), 'Flags now', 'Bans total'].map((t) => h('th', null, t)))),
            h('tbody', null, [...days].reverse().map((d) => h('tr', null, h('td', null, d.day), DASH.map(([, f]) => h('td', null, String(f(d)))), h('td', null, String(d.flagsActive)), h('td', null, String(d.bansTotal)))))))
          )
        : h('p', { class: 'muted' }, 'No days recorded yet. The job writes yesterday at 00:20 UTC; fill a past day below.'),
      days.some((d) => d.newAccountsTruncated) ? h('p', { class: 'warn' }, 'New-account counts are partial on days marked truncated (more than 50,000 accounts).') : null,
      !owner() ? null : h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Fill in a past day'),
        h('div', { class: 'row' }, day, why, h('button', { onclick: async () => { const r = await act(() => call('stats.rollup', { day: day.value, reason: why.value }), 'Day written'); if (r?.ok) show(); } }, 'Compute'))));
  } catch (e) {
    v.replaceChildren(h('p', { class: 'err' }, e.message));
  }
}

// ── audit ─────────────────────────────────────────────────────────────────────
async function auditTab(v) {
  v.append(h('p', { class: 'muted' }, 'Loading…'));
  try {
    const { rows } = await call('audit.list', { limit: 100 });
    v.replaceChildren(rows.length
      ? h('table', null, h('thead', null, h('tr', null, ['When', 'Admin', 'Action', 'Target', 'Reason', 'Change'].map((t) => h('th', null, t)))),
        h('tbody', null, rows.map((r) => h('tr', null, h('td', null, fmt(r.at)), h('td', null, r.adminEmail), h('td', null, r.action), h('td', null, h('code', null, r.target)), h('td', null, r.reason), h('td', null, h('code', null, `${JSON.stringify(r.before)} → ${JSON.stringify(r.after)}`))))))
      : h('p', { class: 'muted' }, 'No admin actions yet.'));
  } catch (e) {
    v.replaceChildren(h('p', { class: 'err' }, e.message));
  }
}

// ── session ───────────────────────────────────────────────────────────────────
$('btn-signin').addEventListener('click', async () => {
  $('signin-msg').textContent = '';
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    $('signin-msg').textContent = e.message;
  }
});
$('btn-signout').addEventListener('click', () => signOut(auth));
$('envtag').hidden = !local;

onAuthStateChanged(auth, async (user) => {
  $('app').hidden = true;
  $('signin').hidden = !!user;
  if (!user) return;
  try {
    // A claim granted after the last sign-in only shows up in a refreshed token.
    await user.getIdToken(true);
    const me = await call('whoami');
    role = me.role === 'support' ? 'support' : 'owner';
    $('who').textContent = `${me.email} (${role})`;
    if (!tabs()[tab]) tab = 'players';
    $('app').hidden = false;
    drawTabs();
    show();
  } catch (e) {
    $('signin').hidden = false;
    $('signin-msg').textContent = e?.code === 'functions/permission-denied' ? `${user.email} is not an admin. Sign in with the admin account.` : (e?.message ?? String(e));
    await signOut(auth);
  }
});
