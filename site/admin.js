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
const fmt = (ms) => (ms ? new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }).replace(/ /g, '\u00a0') : '—');
const short = (s) => (typeof s === 'string' && s.length > 14 ? `${s.slice(0, 6)}…${s.slice(-4)}` : s ?? '—');
const cur = (kind, n) => h('span', { class: `cur ${kind}` }, Number(n ?? 0).toLocaleString());
const coin = (n) => cur('coin', n);
const gem = (n) => cur('gem', n);
/** Gold, silver and bronze discs for the top three; plain number after that. */
const medal = (rank) => h('span', { class: `rank ${rank >= 1 && rank <= 3 ? `r${rank}` : 'plain'}` }, rank);

/** Objects and lists as small key/value chips instead of raw JSON; text and numbers pass through. */
function pretty(v) {
  if (v == null || v === '') return '—';
  if (typeof v !== 'object') return String(v);
  const entries = Array.isArray(v) ? v.map((x) => [null, x]) : Object.entries(v);
  if (!entries.length) return '—';
  return h('span', { class: 'chips' }, entries.map(([k, x]) => h('span', { class: 'chip' }, k != null ? h('i', null, k) : null, x != null && typeof x === 'object' ? pretty(x) : String(x))));
}

/** Toasts: successes fade after 5 s, errors stay until dismissed. say('') clears them all. */
function say(text, kind = 'ok') {
  const box = $('toasts');
  if (!text) { box.replaceChildren(); return; }
  const t = h('div', { class: `toast ${kind}`, role: kind === 'err' ? 'alert' : 'status' },
    h('span', null, text),
    h('button', { class: 'iconbtn toast-x', 'aria-label': 'Dismiss', onclick: () => t.remove() }, '×'));
  box.append(t);
  if (kind !== 'err') setTimeout(() => t.remove(), 5000);
  while (box.children.length > 4) box.firstChild.remove();
}

/** A styled replacement for window.confirm: resolves true on the confirm button, false on Cancel, Esc or a click outside. */
function ask(title, body, okLabel = 'Confirm', danger = false) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const done = (v) => { document.removeEventListener('keydown', key, true); dlg.remove(); prev?.focus?.(); resolve(v); };
    const no = h('button', { onclick: () => done(false) }, 'Cancel');
    const ok = h('button', { class: danger ? 'danger solid' : 'primary', onclick: () => done(true) }, okLabel);
    const dlg = h('div', { class: 'modal-scrim', onclick: (e) => e.target === dlg && done(false) },
      h('div', { class: 'modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'modal-title', 'aria-describedby': 'modal-body' },
        h('h2', { id: 'modal-title' }, title),
        h('p', { id: 'modal-body' }, body),
        h('div', { class: 'modal-actions' }, no, ok)));
    // Focus stays inside the two buttons; Esc must not also close the mobile drawer.
    const key = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); done(false); }
      else if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === no ? ok : no).focus(); }
    };
    document.addEventListener('keydown', key, true);
    document.body.append(dlg);
    (danger ? no : ok).focus();
  });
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
const ALL_TABS = { dashboard: 'Dashboard', players: 'Players', games: 'Games', board: 'Leaderboard', shop: 'Shop', catalog: 'Catalog', audit: 'Audit log', config: 'Config' };
// The server enforces the role; the page just doesn't offer what the support role would be refused.
let role = 'owner';
const owner = () => role === 'owner';
const tabs = () => Object.fromEntries(Object.entries(ALL_TABS).filter(([k]) => owner() || k !== 'config'));
let tab = 'dashboard';
const ICONS = {
  players: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/>',
  games: '<rect x="2.5" y="7" width="19" height="11" rx="4"/><path d="M7 10.5v4M5 12.5h4M16 11.5h.01M18 13.5h.01"/>',
  shop: '<path d="M4 7h16l-1.5 12.5h-13zM8 7a4 4 0 0 1 8 0"/>',
  catalog: '<path d="M12 3 3 7.5l9 4.5 9-4.5zM3 12l9 4.5 9-4.5M3 16.5 12 21l9-4.5"/>',
  board: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 20h8"/>',
  dashboard: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  audit: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7"/>',
  config: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
function navBtn(k, label) {
  const b = h('button', { class: k === tab ? 'on' : '', title: label, onclick: () => { tab = k; say(''); setDrawer(false); drawTabs(); show(); } });
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k] ?? ''}</svg>`;
  b.append(h('span', { class: 'lbl' }, label));
  return b;
}
function drawTabs() {
  const all = Object.entries(tabs());
  $('tabs').replaceChildren(...all.filter(([k]) => k !== 'config').map(([k, l]) => navBtn(k, l)));
  // Settings lives on the account avatar (owner only): a gear in place of the letter, and the whole account block opens it.
  $('tabs-bottom').replaceChildren();
  $('tabs-bottom').parentElement.hidden = true;
  const canConfig = all.some(([k]) => k === 'config');
  const who = $('who-wrap');
  who.classList.toggle('is-link', canConfig);
  who.classList.toggle('on', canConfig && tab === 'config');
  who.toggleAttribute('hidden', false);
  if (canConfig) {
    const open = () => { tab = 'config'; say(''); setDrawer(false); drawTabs(); show(); };
    who.setAttribute('role', 'button');
    who.tabIndex = 0;
    who.title = 'Settings';
    who.onclick = open;
    who.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
    // The gear replaces the letter on the avatar.
    if (!$('avatar').querySelector('svg')) $('avatar').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.config}</svg>`;
  } else {
    who.removeAttribute('role');
    who.removeAttribute('tabindex');
    who.onclick = null;
    who.onkeydown = null;
  }
  $('title').textContent = tab === 'config' ? 'Settings' : (ALL_TABS[tab] ?? '');
}
const shell = () => $('app');
const COLLAPSE_KEY = 'adminSidebarCollapsed';
const mobile = () => window.matchMedia('(max-width:760px)').matches;
const saved = localStorage.getItem(COLLAPSE_KEY);
// No saved choice yet: start as an icon rail on tablet widths, expanded on desktop.
shell().classList.toggle('collapsed', saved === null ? window.matchMedia('(max-width:1024px)').matches : saved === '1');
const setDrawer = (open) => { document.body.classList.toggle('mopen', open); syncMenu(); };
const menuBtns = document.querySelectorAll('.menu-btn');
const syncMenu = () => menuBtns.forEach((b) => b.setAttribute('aria-expanded', String(mobile() ? document.body.classList.contains('mopen') : !shell().classList.contains('collapsed'))));
// The toggle sits after the brand in the sidebar (in the icon rail it replaces the logo on hover); a second one in the top bar serves phones and touch screens. A drawer on a phone, the icon rail on larger screens.
menuBtns.forEach((b) => b.addEventListener('click', () => {
  if (mobile()) { setDrawer(!document.body.classList.contains('mopen')); return; }
  const c = shell().classList.toggle('collapsed');
  localStorage.setItem(COLLAPSE_KEY, c ? '1' : '0');
  syncMenu();
}));
syncMenu();
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setDrawer(false); });
window.matchMedia('(max-width:760px)').addEventListener('change', (e) => { if (!e.matches) setDrawer(false); });
$('scrim').addEventListener('click', () => setDrawer(false));
function show() {
  const v = $('view');
  v.replaceChildren();
  if (tab === 'players') playersTab(v);
  else if (tab === 'games') gamesTab(v);
  else if (tab === 'shop') shopTab(v);
  else if (tab === 'catalog') catalogTab(v);
  else if (tab === 'board') boardTab(v);
  else if (tab === 'dashboard') dashboardTab(v);
  else if (tab === 'config') configTab(v);
  else auditTab(v);
}

// ── players ───────────────────────────────────────────────────────────────────
let pendingFind = null;
/** Opens a player's card from any list: switches to the Players tab and looks them up. */
function openPlayer(uid) {
  pendingFind = uid;
  tab = 'players';
  say('');
  drawTabs();
  show();
}
const uidLink = (uid, name) => (uid && uid !== 'deleted' ? h('a', { href: '#', onclick: (e) => { e.preventDefault(); openPlayer(uid); } }, name || short(uid)) : name || uid || '—');
/** A scrollable table from a header list and rows of cells (strings, numbers or nodes). */
const grid = (heads, rows) => {
  const isNum = (c) => typeof c === 'number' || !!c?.classList?.contains('cur');
  const numCol = (i) => rows.length > 0 && isNum(rows[0][i]);
  const cell = (c) => (c == null ? '—' : typeof c === 'number' ? c.toLocaleString() : c);
  return h('div', { class: 'tablewrap' }, h('table', null,
    h('thead', null, h('tr', null, heads.map((t, i) => h('th', numCol(i) ? { class: 'num' } : null, t)))),
    h('tbody', null, rows.map((r) => h('tr', null, r.map((c) => h('td', isNum(c) ? { class: 'num' } : null, cell(c))))))));
};
// ── pagination ────────────────────────────────────────────────────────────────
// Every data table in the view gets a pager. Rows already loaded are paged on the client;
// server-cursor lists (players, games, purchases) pass `more` so Next fetches the next batch.
let pageSize = Number(localStorage.getItem('adminPageSize')) || 20;
function attachPager(table, opts = {}) {
  if (!table?.tBodies[0]) return;
  if (table._pager) { Object.assign(table._pager.opts, opts); table._pager.render(); return; }
  const nav = h('div', { class: 'pager' });
  const st = { page: 0, opts, busy: false };
  const rows = () => [...table.tBodies[0].rows];
  const canMoreRaw = () => !!(st.opts.hasMore && st.opts.hasMore());
  const canMore = canMoreRaw;
  const go = async (p) => {
    if (st.busy) return;
    // Fetch batches until the wanted page is filled (a batch can be smaller than a page) or the list ends.
    if (p * pageSize >= rows().length && canMore()) {
      st.busy = true; st.render();
      try {
        for (let i = 0; i < 50 && (p + 1) * pageSize > rows().length && canMore(); i++) await st.opts.more();
      } finally { st.busy = false; }
    }
    st.page = Math.max(0, Math.min(p, Math.ceil(rows().length / pageSize) - 1));
    st.render();
  };
  st.render = () => {
    const all = rows(), loaded = all.length;
    // With a known server total the pager counts every page, loaded or not.
    const known = st.opts.total ? st.opts.total() : null;
    const n = known != null && canMoreRaw() ? Math.max(known, loaded) : loaded, pages = Math.max(1, Math.ceil(n / pageSize));
    if (st.page >= pages) st.page = pages - 1;
    all.forEach((r, i) => { r.hidden = Math.floor(i / pageSize) !== st.page; });
    const more = canMore() && known == null;
    if (n <= pageSize && !canMore()) { nav.hidden = true; nav.replaceChildren(); return; }
    nav.hidden = false;
    const a = n ? st.page * pageSize + 1 : 0, b = Math.min(n, (st.page + 1) * pageSize);
    const btn = (label, p, extra = {}) => h('button', { onclick: () => go(p), ...extra }, label);
    const nums = [];
    const win = new Set([0, pages - 1, st.page - 1, st.page, st.page + 1].filter((x) => x >= 0 && x < pages));
    let last = -1;
    [...win].sort((x, y) => x - y).forEach((x) => {
      if (x - last > 1) nums.push(h('span', { class: 'gap' }, '…'));
      nums.push(btn(String(x + 1), x, { class: x === st.page ? 'on' : '', 'aria-current': x === st.page ? 'page' : null }));
      last = x;
    });
    if (more) nums.push(h('span', { class: 'gap' }, '…'));
    const size = h('select', { 'aria-label': 'Rows per page', onchange: (e) => { pageSize = Number(e.target.value); localStorage.setItem('adminPageSize', String(pageSize)); st.page = 0; document.querySelectorAll('#view table').forEach((t) => t._pager?.render()); } },
      [10, 20, 50, 100].map((k) => h('option', { value: String(k), ...(k === pageSize ? { selected: true } : {}) }, `${k} / page`)));
    nav.replaceChildren(
      h('span', { class: 'info' }, st.busy ? 'Loading…' : `${a}–${Math.min(b, n)} of ${n}${more ? '+' : ''}`),
      btn('‹ Prev', st.page - 1, { disabled: st.page === 0 || st.busy, 'aria-label': 'Previous page' }),
      ...nums,
      btn('Next ›', st.page + 1, { disabled: (st.page >= pages - 1 && !canMore()) || st.busy, 'aria-label': 'Next page' }),
      size);
  };
  st.go = go;
  table._pager = st;
  const anchor = table.parentElement?.classList.contains('tablewrap') ? table.parentElement : table;
  anchor.after(nav);
  st.render();
}
// Catch every table any tab renders (including rows appended later), without touching each tab.
new MutationObserver((muts) => {
  for (const m of muts) {
    if (m.target.closest?.('.pager') || [...m.addedNodes].some((n) => n.classList?.contains('pager'))) continue;
    $('view').querySelectorAll('table:not(.kv)').forEach((t) => { if (t._pager) t._pager.render(); else if (t.tBodies[0]?.rows.length > pageSize) attachPager(t); });
    return;
  }
}).observe($('view'), { childList: true, subtree: true });
const botTag = () => h('span', { class: 'tag bot' }, 'BOT');
const tags = (r) => [r.bot ? botTag() : null, r.banned ? h('span', { class: 'tag bad' }, 'banned') : null, r.flagged ? h('span', { class: 'tag bad' }, 'flagged') : null];
const loadingEl = () => h('div', { class: 'loading', role: 'status' }, 'Loading…');
const loading = (v) => v.append(loadingEl());
const fail = (v, e) => v.replaceChildren(h('p', { class: 'err' }, e.message));

const ART = (id) => `/img/archers/${/^[a-z]+$/.test(id || '') ? id : 'adventurer'}.jpg`;
/** A player's own profile picture (their Google photo); without one (and for a bot, which has none), a neutral tile with their initial. */
const initial = (p) => h('span', { class: 'ptile init', 'aria-hidden': 'true' }, (p.name || p.uid || '?').trim().charAt(0).toUpperCase());
function tile(p) {
  const img = h('img', { class: 'ptile', alt: '', loading: 'lazy', width: 32, height: 32 });
  if (!p.photo) return initial(p);
  img.src = p.photo;
  img.referrerPolicy = 'no-referrer';
  img.addEventListener('error', () => img.replaceWith(initial(p)), { once: true });
  return img;
}
const archerCell = (p) => h('span', { class: 'archer' }, h('img', { class: 'aicon', alt: '', loading: 'lazy', width: 28, height: 28, src: ART(p.art) }), p.character);
const playerCell = (p) => h('span', { class: 'pcell' }, tile(p), uidLink(p.uid, p.name), tags(p));

// ── item cards (Catalog, Shop): the Players look for things instead of people ──
const RARITY = { starter: 'Starter', common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };
const rarityTag = (r) => h('span', { class: `tag rar ${RARITY[r] ? r : 'common'}` }, RARITY[r] ?? String(r ?? '—'));
const GLYPHS = {
  bow: '<path d="M7 3c8 3 8 15 0 18M7 3v18M7 12h11M15 9l3 3-3 3"/>',
  arrow: '<path d="M4 20 20 4M20 4h-6M20 4v6M4 20l-1-4M4 20l4 1"/>',
  chest: '<path d="M3 11h18v8H3zM3 11a9 5 0 0 1 18 0M12 14v3"/>',
  tour: '<path d="M3 20 9 8l4 7 3-4 5 9zM6 5h.01"/>',
  pack: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
  card: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9 8h6M9 12h6"/>',
};
// The game's own art. Bows and arrows are the painted gear sprites; chests are the painted chests, recoloured per tier exactly as
// `tierChestTexture` in phaser-game/src/ui/paint.ts does (silver has its own painting). Change both together.
const CHEST_ART = { basic: ['chest_silver', null], silver: ['chest_hourly', '#ffc933'], gold: ['chest_mega', '#3fe4f5'], epic: ['chest_mega', '#b35cff'] };
/** One bow and one arrow per rarity, for tiles that stand for "a bow of this rarity" (gear packs, the gear deal). */
const REP_GEAR = { bow: { common: 'oak', rare: 'falcon', epic: 'storm', legendary: 'dragonbone' }, arrow: { common: 'iron', rare: 'steel', epic: 'obsidian', legendary: 'starfire' } };
const gearImg = (kind, id, cls) => h('img', { class: cls, alt: '', loading: 'lazy', src: `/img/gear/${kind}_${/^[a-z]+$/.test(id || '') ? id : kind === 'bow' ? 'training' : 'wooden'}.png` });
function chestImg(tier, cls) {
  const [file, color] = CHEST_ART[tier] ?? CHEST_ART.basic;
  const url = `/img/chests/${file}.png`;
  const img = h('img', { class: cls, alt: '', loading: 'lazy', src: url });
  if (color) {
    const src = new Image();
    src.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = src.width; c.height = src.height;
        const x = c.getContext('2d');
        x.filter = 'grayscale(1) brightness(1.55) contrast(1.2)';
        x.drawImage(src, 0, 0);
        x.filter = 'none';
        x.globalCompositeOperation = 'multiply';
        x.fillStyle = color;
        x.fillRect(0, 0, c.width, c.height);
        x.globalCompositeOperation = 'destination-in';
        x.drawImage(src, 0, 0);
        img.src = c.toDataURL(); // a browser without canvas filters keeps the untinted painting
      } catch { /* keep the plain art */ }
    };
    src.src = url;
  }
  return img;
}
/** The big picture on a Catalog card: the item on the game's rarity plate. */
function artBanner(kind, item) {
  const rar = RARITY[item.rarity] ? item.rarity : 'starter';
  const art = kind === 'chest' ? chestImg(item.tier, 'aimg chest') : gearImg(kind, item.id, `aimg ${kind}`);
  return h('div', { class: `iart ${kind === 'chest' ? 'chestplate' : rar}` }, art);
}
function itemTile(kind, item) {
  if (kind === 'bow' || kind === 'arrow') return h('span', { class: `atile ${RARITY[item.rarity] ? item.rarity : 'starter'}` }, gearImg(kind, item.id ?? REP_GEAR[kind][item.rarity], `aimg ${kind}`));
  if (kind === 'chest') return h('span', { class: 'atile' }, chestImg(item.tier, 'aimg chest'));
  if (kind === 'archer') return h('img', { class: 'ptile big', alt: '', loading: 'lazy', width: 44, height: 44, src: ART(item.id) });
  const t = h('span', { class: `itile ${RARITY[item.rarity] ? item.rarity : ''}`, 'aria-hidden': 'true' });
  t.innerHTML = `<svg viewBox="0 0 24 24">${GLYPHS[kind] ?? GLYPHS.pack}</svg>`; // static strings only, never server text
  return t;
}
const itemCard = ({ tile: t, art, title, tags: tg, rows, foot }) => h('div', { class: 'icard' },
  art ?? null,
  h('div', { class: 'ihead' }, t, h('b', null, title), h('span', { class: 'chips' }, tg ?? [])),
  rows?.length ? table(rows) : null, foot ?? null);
const cardGrid = (cards) => h('div', { class: 'cgrid' }, cards);
const prod = ({ tile: t, title, sub, price }) => h('div', { class: 'prod' }, t, h('div', { class: 'pbody' }, h('b', null, title), sub ? h('small', null, sub) : null), h('div', { class: 'pprice' }, price));

function playerList(v) {
  const sort = h('select', { 'aria-label': 'Sort players' }, ['recent', 'coins', 'gems', 'level', 'wins', 'flagged'].map((k) => h('option', { value: k }, { recent: 'Most recently active', coins: 'Most coins', gems: 'Most gems', level: 'Highest level', wins: 'Most wins', flagged: 'Cheat-flagged' }[k])));
  const kind = h('select', { 'aria-label': 'Players or bots' }, h('option', { value: 'all' }, 'Players and bots'), h('option', { value: 'humans' }, 'Players only'), h('option', { value: 'bots' }, 'Bots only'));
  const body = h('div');
  let next = null, total = null;
  const load = async (reset) => {
    if (reset) { body.replaceChildren(); next = null; total = null; }
    try {
      const r = await call('players.list', { sort: sort.value, limit: 25, ...(kind.value !== 'humans' ? { kind: kind.value } : {}), ...(next ? { after: next } : {}) });
      total = r.total;
      if (reset) body.append(h('p', { class: 'muted', id: 'plist-total' }, kind.value === 'bots' ? `${r.total} server-played accounts` : kind.value === 'all' ? `${r.total} players and bots` : `${r.total} players with a save`));
      const t = body.querySelector('table');
      // Coins and gems sit left-aligned (a plain wrapper keeps them out of the right-aligned number columns).
      const rows = r.rows.map((p) => [playerCell(p), p.level, p.bot ? h('span', { class: 'left muted', style: 'display:inline-flex;align-items:center;gap:6px;white-space:nowrap', title: 'Lifetime coins this bot\'s wins paid. Bots have no wallet, so there is no balance.' }, p.earned === undefined ? '—' : [coin(p.earned), 'earned']) : h('span', { class: 'left' }, coin(p.coins)), p.bot ? h('span', { class: 'left muted', title: 'Bots have no wallet' }, '—') : h('span', { class: 'left' }, gem(p.gems)), `${p.wins} / ${p.losses}`, archerCell(p), p.archersOwned, fmt(p.updatedAt)]);
      if (t) t.tBodies[0].append(...grid([], rows).querySelectorAll('tbody tr'));
      else body.append(grid(['Player', 'Level', 'Coins', 'Gems', 'Wins / losses', 'Archer', 'Owned', 'Last active'], rows));
      next = r.next;
      attachPager(body.querySelector('table'), { more: () => load(false), hasMore: () => !!next, total: () => total });
    } catch (e) { fail(body, e); }
  };
  sort.addEventListener('change', () => load(true));
  kind.addEventListener('change', () => { sort.hidden = kind.value === 'bots'; load(true); });
  const bans = h('div');
  const showBans = h('button', { onclick: async () => { try { const r = await call('bans.list', {}); bans.replaceChildren(r.rows.length ? grid(['Player', 'Banned', 'Reason'], r.rows.map((b) => [uidLink(b.uid, b.name), fmt(b.at), b.reason])) : h('p', { class: 'muted' }, 'Nobody is banned.')); } catch (e) { fail(bans, e); } } }, 'Show banned players');
  v.append(h('div', { class: 'toolbar', style: 'margin-top:24px' }, h('b', null, 'All players'), kind, sort, showBans), bans, body);
  load(true);
}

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
  v.append(h('div', { class: 'toolbar' }, q, h('button', { class: 'primary', onclick: () => q.value.trim() && find(q.value.trim()) }, 'Find')), out);
  if (pendingFind) { const id = pendingFind; pendingFind = null; q.value = id; find(id); } else playerList(v);
}

const table = (rows) => h('table', { class: 'kv' }, h('tbody', null, rows.map(([k, val]) => h('tr', null, h('td', { class: 'k' }, k), h('td', null, val)))));

/** A server-played account: read-only, with the settings players never see. */
function botCard(p) {
  const d = p.settings;
  const q = p.profile;
  return h('div', null,
    h('div', { class: 'card' },
      h('h2', { style: 'margin-top:0' }, q.name, ' ', botTag()),
      table([
        ['uid', h('code', null, p.uid)],
        ['friend code', p.friendCode ? h('code', null, `${p.friendCode.slice(0, 4)}-${p.friendCode.slice(4)}`) : '—'],
        ['country', q.country],
        ['member since', fmt(q.joinedAt)],
        ['level / power', `${q.level} / ${q.power}`],
        ['wins / losses', `${q.wins} / ${q.losses}`],
        ['archer', `${q.character} (level ${q.archerLevel})`],
      ])),
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Settings (read-only)'),
      table([
        ['play style / win chance', `${d.style} / ${Math.round(d.skill * 100)}% (now ${Math.round((d.skillNow ?? d.skill) * 100)}%)`],
        ['coins earned (lifetime)', d.earned === undefined ? '—' : coin(d.earned)],
        ['base hours (UTC)', `${d.activeFrom}:00 for ${d.activeHours} h`],
        ['next play windows (your time)', (d.nextWindows ?? []).length ? (d.nextWindows).map(([a, b]) => `${fmt(a)} – ${new Date(b).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`).join(' | ') : 'none in the next 3 days'],
        ['lapsed', d.lapsed ? 'yes (does not play, never matched)' : 'no'],
        ['pending friend requests', Object.keys(d.pending).length ? Object.entries(d.pending).map(([u, a]) => `${short(u)}: ${a.answer} at ${fmt(a.at)}`).join(' | ') : 'none'],
      ])),
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Recent matches'),
      q.recent.length ? grid(['When', 'Opponent', 'Score', 'Result'], q.recent.map((m) => [fmt(m.at), m.opponent, `${m.scores[0]}–${m.scores[1]}`, m.won ? 'won' : 'lost'])) : h('p', { class: 'muted' }, 'None yet.')));
}

function playerCard(p, reload) {
  if (p.bot) return botCard(p);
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
        ['friend code', p.friendCode ? h('code', null, `${p.friendCode.slice(0, 4)}-${p.friendCode.slice(4)}`) : '—'],
        ['email', a?.email ?? '—'],
        ['sign-in', (a?.providers ?? []).join(', ') || 'none'],
        ['created / last seen', `${a?.created ?? '—'} / ${a?.lastSignIn ?? '—'}`],
        ['country', p.profile?.country || '—'],
        ['device', p.device ? `${short(p.device.device)} (${fmt(p.device.at)})` : '—'],
      ])),
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Economy'),
      e ? table([
        ['coins / gems', h('span', null, coin(e.coins), ' ', gem(e.gems))],
        ['level / xp', `${e.level} / ${e.xp}`],
        ['wins / losses', `${e.wins} / ${e.losses}`],
        ['archer', e.character],
        ['held wins', e.pendingWins],
        ['cheat flag', e.flag ? `${e.flag.reason} until ${fmt(e.flag.until)}` : 'none'],
        ['last integrity', e.lastIntegrity ? `${e.lastIntegrity.verdict} ${fmt(e.lastIntegrity.at)}` : '—'],
        ['save version', e.version],
      ]) : h('p', { class: 'muted' }, 'No economy save yet.'),
      p.integrity ? h('p', { class: 'muted' }, h('span', null, 'Integrity log: ', pretty(p.integrity))) : null,
      p.ban ? h('p', { class: 'err' }, `Banned ${fmt(p.ban.at)}: ${p.ban.reason}`) : null),
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Actions'),
      h('div', { class: 'row' }, reason),
      h('h3', null, 'Balance'),
      h('div', { class: 'row' }, kind, amount,
        h('button', { onclick: () => run('players.grant', { kind: kind.value, amount: Number(amount.value) }, 'Balance changed') }, 'Grant (negative takes away)')),
      h('h3', null, 'Cheat flag'),
      h('div', { class: 'row' }, days, h('span', { class: 'muted' }, 'days'),
        h('button', { onclick: () => run('players.setFlag', { days: Number(days.value) }, 'Flag set') }, 'Set cheat flag'),
        h('button', { onclick: () => run('players.clearFlag', {}, 'Flag cleared') }, 'Clear flag')),
      h('h3', null, 'Account'),
      !owner() ? null : h('div', { class: 'row' },
        h('button', { disabled: !e?.device && !p.device, onclick: async () => (await ask('Release the device lock?', 'The next device to open the game takes the account; nobody is signed out now.', 'Release lock')) && run('players.resetDevice', {}, 'Device lock released') }, 'Reset device lock'),
        h('span', { class: 'muted' }, 'For a player stuck on "playing on another device".')),
      h('div', { class: 'row' },
        !owner() ? null : p.ban
          ? h('button', { onclick: () => run('players.unban', {}, 'Unbanned') }, 'Unban')
          : h('button', { class: 'danger', onclick: async () => (await ask('Ban this account?', 'They cannot use the economy or join online matches.', 'Ban', true)) && run('players.ban', {}, 'Banned') }, 'Ban'),
        h('button', { onclick: reload }, 'Refresh'))),
    p.friends?.length ? h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Friends'),
      grid(['Player', '', 'Since'], p.friends.map((f) => [uidLink(f.uid, short(f.uid)), f.bot ? botTag() : null, fmt(f.since)]))) : null,
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Online matches'),
      p.matches.length
        ? h('table', null, h('thead', null, h('tr', null, ['When', 'Match', 'Mode', 'Players', 'Result', 'Paid', 'Reports'].map((t) => h('th', null, t)))),
          h('tbody', null, p.matches.map((m) => h('tr', null,
            h('td', null, fmt(m.when)), h('td', null, h('code', null, short(m.id))), h('td', null, m.mode || '—'), h('td', null, m.players.map(short).join(' vs ')),
            h('td', null, matchResult(m)),
            h('td', null, paidCell(m.payouts, short)),
            h('td', null, Object.entries(m.reports).map(([u, r]) => `${short(u)}: ${r.conceded ? 'conceded' : r.won ? 'won' : 'lost'} ${JSON.stringify(r.scores ?? '')}`).join(' | ') || 'none yet')))))
        : h('p', { class: 'muted' }, 'No online matches recorded.')),
    e ? h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Archers, gear and progress'),
      grid(['Archer', 'Owned', 'Level', 'Cards'], Object.entries(e.archers).map(([id, a]) => [id + (id === e.character ? ' (selected)' : ''), a.owned ? 'yes' : 'no', a.owned ? a.level : '—', a.cards])),
      e.gear ? table([
        ['bows (uses left)', Object.entries(e.gear.bows).map(([k, n]) => `${k}: ${n}`).join(', ') || 'none'],
        ['arrows (uses left)', Object.entries(e.gear.arrows).map(([k, n]) => `${k}: ${n}`).join(', ') || 'none'],
        ['equipped', `${e.gear.bow} / ${e.gear.arrow}`],
      ]) : null,
      table([
        ['tour', e.tour],
        ['chests', e.chests.map((c) => (c ? `${c.tier}${c.startedAt ? '' : ' (waiting)'}` : 'empty')).join(', ') || '—'],
        ['lifetime', e.totals ? `${e.totals.wins} wins, ${e.totals.headshots} headshots, ${e.totals.flawless} flawless, ${e.totals.birds} birds, ${e.totals.chestsOpened} chests, best streak ${e.totals.bestStreak}` : '—'],
        ['this week', e.weekStats ? `${e.weekStats.matches} matches, ${e.weekStats.wins} wins, best streak ${e.weekStats.bestStreak}` : '—'],
        ['ads today', pretty(e.adsToday)],
      ])) : null,
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Purchases'),
      p.purchases.length
        ? table(p.purchases.map((x) => [fmt(x.createdAt), `${x.productId} ${x.voidedAt ? `(voided ${fmt(x.voidedAt)})` : ''} ${x.token}`]))
        : h('p', { class: 'muted' }, 'None.')));
}

/** One line per player so a long payout never squeezes into a tall sliver of a column. */
const paidCell = (payouts, name) => {
  const e = Object.entries(payouts);
  return e.length ? h('div', { class: 'lines' }, e.map(([u, o]) => h('div', null, `${name(u)}: ${o.verdict} `, coin(o.coins), ' ', h('span', { class: 'chip' }, `${o.xp} xp`)))) : '—';
};

/** The Games table's result: a coloured ending tag, then who won. */
const resultCell = (m, names = {}) => {
  if (!m.decided) return h('span', { class: 'tag' }, m.endedAt ? 'ended' : 'open / unrecorded');
  if (!m.winner) return h('span', { class: 'tag bad' }, `disputed (${m.reason || '—'})`);
  return h('span', { class: 'pcell' }, h('span', { class: `tag ${m.reason === 'score' ? 'ok' : 'bad'}` }, m.reason || '—'), `${names[m.winner] || short(m.winner)} won`);
};

/** Winner and how the match ended; old records (before match logging) have neither. */
function matchResult(m, names = {}) {
  if (!m.decided) return m.endedAt ? 'ended' : 'open / unrecorded';
  return `${m.winner ? `${names[m.winner] || short(m.winner)} won` : 'disputed'} (${m.reason || '—'})`;
}

// ── config ────────────────────────────────────────────────────────────────────
async function configTab(v) {
  v.append(loadingEl());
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
  const live = h('input', { type: 'checkbox', class: 'switch', ...(ads.live ? { checked: true } : {}) });
  const uids = h('textarea', { 'aria-label': 'Tester uids' });
  uids.value = lines(ads.testUids);
  const devs = h('textarea', { 'aria-label': 'Tester devices' });
  devs.value = lines(ads.testDevices);
  // Economy numbers: one input per editable number, filled with what the server pays now, with its default and allowed range.
  const eff = c.effective.economy;
  const dflt = c.defaults.economy;
  const pathGet = (o, p) => p.split('.').reduce((x, k) => x?.[k], o);
  const ecoInputs = Object.entries(c.economyBounds).map(([path, [lo, hi]]) => {
    const i = h('input', { type: 'number', step: '1', min: String(lo), max: String(hi), style: 'width:110px', 'aria-label': path });
    i.value = String(pathGet(eff, path));
    return { path, lo, hi, def: pathGet(dflt, path), input: i };
  });
  const ecoReason = h('input', { class: 'wide', placeholder: 'Reason (required)', 'aria-label': 'Reason for economy change' });
  // Saves only the numbers that differ from the defaults, so a number set back to its default stops being an override.
  const ecoValue = () => {
    const out = { v: 1 };
    for (const x of ecoInputs) {
      const n = Number(x.input.value);
      if (x.input.value === '' || n === x.def) continue;
      const [group, ...rest] = x.path.split('.');
      const key = rest.pop();
      let node = (out[group] ??= {});
      for (const k of rest) node = (node[k] ??= {});
      node[key] = n;
    }
    return out;
  };
  const rowsOf = (prefix) => ecoInputs.filter((x) => x.path.startsWith(prefix)).map((x) => [x.path.slice(prefix.length), String(x.def), `${x.lo} to ${x.hi}`, x.input, pathGet(eff, x.path) !== x.def ? h('span', { class: 'tag' }, 'changed') : null]);
  const adsReason = h('input', { class: 'wide', placeholder: 'Reason (required)', 'aria-label': 'Reason for ads change' });
  const confirmBox = h('input', { placeholder: 'GO LIVE', style: 'width:140px', 'aria-label': 'Typed confirmation' });
  const sel = (opts, cur, label) => { const s = h('select', { 'aria-label': label }, opts.map((o) => h('option', { value: o }, o))); s.value = cur; return s; };
  const integ = sel(['off', 'log', 'enforce'], ac.integrity, 'Integrity');
  const detect = sel(['log', 'enforce'], ac.detect, 'Detect');
  const pair = h('input', { type: 'number', min: '1', max: '100', value: String(ac.pairLimit), style: 'width:90px', 'aria-label': 'Pair limit' });
  const acReason = h('input', { class: 'wide', placeholder: 'Reason (required)', 'aria-label': 'Reason for anti-cheat change' });
  const save = (doc, value, reason, extra) => act(() => call('config.set', { doc, value, reason: reason.value, ...extra }), 'Saved');
  // An older admin function (one `sit` switch, before the eight below) sends no `online`: the card is left out until the new one is deployed.
  const feats = c.effective.features?.online === undefined ? null : c.effective.features;
  const FEATURE_ROWS = [
    ['Sit: kneel under arrows', 'Hold the left half of the screen. One switch per match type; needs an app build on online protocol sa-5 or later.', [
      ['sitPractice', 'Practice', 'vs the computer'],
      ['sitBot', 'Bot matches', 'the matched opponent is a server bot'],
      ['sitOnline', 'Online matches', 'the host phone decides for both players'],
      ['sitFriend', 'Friend duels', 'a friend challenge, online or against a server-played friend']]],
    ['Game parts', 'All on today. Switch one off to hide it from every player.', [
      ['spinWin', 'Spin & Win', 'hides the daily wheel on HOME'],
      ['targetSmash', 'Target Smash', 'hides the mini-game on HOME'],
      ['challenges', 'Challenges', 'hides the Challenges banner on HOME'],
      ['online', 'Online and friend duels', 'off: PLAY meets the server bot instead of searching, and friend duels are refused']]],
  ];
  const featBoxes = {};
  const featReason = h('input', { class: 'wide', placeholder: 'Reason (required)', 'aria-label': 'Reason for features change' });
  const featRow = ([key, name, note]) => {
    const box = h('input', { type: 'checkbox', class: 'switch', 'aria-label': name, ...(feats[key] ? { checked: true } : {}) });
    featBoxes[key] = box;
    return h('div', { class: 'row' }, h('label', { class: 'switchrow' }, box, h('span', null, h('b', null, name), ' ', h('span', { class: 'muted' }, note))));
  };
  const featCard = feats ? h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Game features (config/features)'),
      h('p', { class: 'muted' }, 'On or off for every player at once, not per account. Open apps pick a change up within seconds and use it from their next match; an offline app uses the last value it saw. These are app switches, not server blocks: an old app build ignores them.'),
      ...FEATURE_ROWS.flatMap(([title, blurb, rows]) => [h('h3', null, title), h('p', { class: 'muted', style: 'margin:0 0 8px' }, blurb), ...rows.map(featRow)]),
      h('div', { class: 'row' }, featReason),
      h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => save('features', Object.fromEntries(Object.entries(featBoxes).map(([key, box]) => [key, box.checked])), featReason) }, 'Save features'))) : '';
  // Server bots (config/bots): an older admin function sends no `bots` effective config, so the card waits for the new one.
  const bots = c.effective.bots;
  const BOT_ROWS = [
    ['Look like players (on by default)', [
      ['presenceMatch', 'In a match', 'a bot shows "in a match" on its profile while it plays a background match'],
      ['schedule', 'Local-time schedules', 'play windows follow the bot\'s country evenings and vary day to day'],
      ['drift', 'Skill drift', 'win chance moves a little week to week, after a level-up and a losing streak'],
      ['scores', 'Human score shapes', 'background scores and match lengths follow human-like shapes'],
      ['rhythm', 'Busy and quiet weeks', 'some weeks a bot plays a lot, some barely at all'],
      ['archers', 'Archer changes', 'a bot sometimes switches its main archer between weeks']]],
    ['New to players (off by default)', [
      ['friendRequests', 'Bots send friend requests', 'after a match a bot may ask the player to be friends (one request per player per bot ever, one a day per player)'],
      ['rosterGrowth', 'Roster growth', 'new bot accounts join every few days (up to 150), a few stop playing, a few rename once']]],
  ];
  const botBoxes = {};
  const botReason = h('input', { class: 'wide', placeholder: 'Reason (required)', 'aria-label': 'Reason for server bots change' });
  const botRow = ([key, name, note]) => {
    const box = h('input', { type: 'checkbox', class: 'switch', 'aria-label': name, ...(bots[key] ? { checked: true } : {}) });
    botBoxes[key] = box;
    return h('div', { class: 'row' }, h('label', { class: 'switchrow' }, box, h('span', null, h('b', null, name), ' ', h('span', { class: 'muted' }, note))));
  };
  const botsCard = bots ? h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Server bots (config/bots)'),
      h('p', { class: 'muted' }, 'How the 60+ server-played accounts behave. Takes effect within a minute on the server; no app update needed. Switching one off returns that behaviour to how it was before.'),
      ...BOT_ROWS.flatMap(([title, rows]) => [h('h3', null, title), ...rows.map(botRow)]),
      h('div', { class: 'row' }, botReason),
      h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => save('bots', Object.fromEntries(Object.entries(botBoxes).map(([key, box]) => [key, box.checked])), botReason) }, 'Save server bots'))) : '';
  v.replaceChildren(
    featCard,
    botsCard,
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Rewarded ads (config/ads)'),
      h('p', { class: 'muted' }, 'Test ads are shown until live is on. Accounts in "tester uids" always get test ads, even when live is on.'),
      h('div', { class: 'row' }, h('label', { class: 'switchrow' }, live, h('span', null, 'Live ads'))),
      ads.live && !ads.testUids.length ? h('p', { class: 'warn' }, 'Live with no testers listed.') : null,
      h('p', { class: 'muted' }, 'Tester uids (one per line)'), uids,
      h('p', { class: 'muted' }, 'Tester device ids (one per line)'), devs,
      h('div', { class: 'row' }, adsReason),
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'To turn live on, type GO LIVE:'), confirmBox,
        h('button', { class: 'primary', onclick: () => save('ads', { live: live.checked, testUids: split(uids.value), testDevices: split(devs.value) }, adsReason, { confirm: confirmBox.value }) }, 'Save ads config'))),
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Anti-cheat (config/anticheat)'),
      h('div', { class: 'row' }, h('label', { class: 'field' }, h('span', null, 'Play Integrity'), integ), h('label', { class: 'field' }, h('span', null, 'Cheat detection'), detect), h('label', { class: 'field' }, h('span', null, 'Paid matches per opponent per day'), pair)),
      integ.value === 'enforce' ? h('p', { class: 'warn' }, 'Enforce cuts rewards to XP only for devices that fail Play Integrity.') : null,
      h('div', { class: 'row' }, acReason),
      h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => save('anticheat', { integrity: integ.value, detect: detect.value, pairLimit: Number(pair.value) }, acReason) }, 'Save anti-cheat config'))),
    owner() ? h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Economy numbers (config/economy)'),
      h('p', { class: 'muted' }, 'What a rewarded match pays and what each chest holds. Changes apply to every signed-in player at once; their screens show the new numbers the next time they open the game. Guests playing offline keep the built-in numbers. Each number may go from a quarter to four times its default.'),
      h('h3', null, 'Rewarded matches'), grid(['Number', 'Default', 'Allowed', 'Now', ''], rowsOf('match.')),
      h('h3', null, 'Chest contents (before the tour multiplier)'), grid(['Number', 'Default', 'Allowed', 'Now', ''], rowsOf('chests.')),
      h('div', { class: 'row' }, ecoReason),
      h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: () => act(() => call('config.set', { doc: 'economy', value: ecoValue(), reason: ecoReason.value }), 'Saved').then((r) => r?.ok && configTab(v.replaceChildren() || v)) }, 'Save economy numbers'),
        h('button', { onclick: async () => (await ask('Reset all economy numbers?', 'Every number goes back to the built-in default.', 'Reset all', true)) && act(() => call('config.set', { doc: 'economy', value: { v: 1 }, reason: ecoReason.value }), 'Back to the defaults').then((r) => r?.ok && configTab(v.replaceChildren() || v)) }, 'Reset all to defaults'))) : null,
    h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Billing (read only)'), pretty(c.raw.billing)));
}

// ── games ─────────────────────────────────────────────────────────────────────
async function gamesTab(v) {
  const mode = h('select', { 'aria-label': 'Mode' }, [['', 'All modes'], ['online', 'Online'], ['friend', 'Friend duels'], ['bot', 'Bot matches']].map(([k, l]) => h('option', { value: k }, l)));
  const reason = h('select', { 'aria-label': 'End reason' }, [['', 'Any ending'], ['score', 'Score'], ['abandon', 'Abandon'], ['forfeit', 'Forfeit']].map(([k, l]) => h('option', { value: k }, l)));
  const body = h('div');
  let next = null;
  const load = async (reset) => {
    if (reset) { body.replaceChildren(); next = null; }
    try {
      const r = await call('matches.list', { limit: 50, ...(mode.value ? { mode: mode.value } : {}), ...(reason.value ? { reason: reason.value } : {}), ...(next ? { before: next } : {}) });
      const isBot = new Set(r.bots ?? []);
      const nm = (u) => h('span', { class: 'pcell' }, tile({ uid: u, name: r.names[u] }), uidLink(u, r.names[u]), isBot.has(u) ? botTag() : null);
      const rows = r.rows.map((m) => [fmt(m.when), h('code', null, short(m.id)), h('span', { class: 'tag' }, m.mode || '—'), h('span', { class: 'pcell nw' }, nm(m.players[0]), ' vs ', nm(m.players[1])), resultCell(m, r.names), paidCell(m.payouts, (u) => r.names[u] || short(u))]);
      const t = body.querySelector('table');
      if (t) t.tBodies[0].append(...grid([], rows).querySelectorAll('tbody tr'));
      else body.append(rows.length ? grid(['When', 'Match', 'Mode', 'Players', 'Result', 'Paid'], rows) : h('p', { class: 'muted' }, 'No matches recorded.'));
      next = r.next;
      attachPager(body.querySelector('table'), { more: () => load(false), hasMore: () => !!next });
    } catch (e) { fail(body, e); }
  };
  mode.addEventListener('change', () => load(true));
  reason.addEventListener('change', () => load(true));
  v.append(h('p', { class: 'muted' }, 'Online, friend and bot matches, newest first (practice leaves no record). A bot looks like a player here, with a BOT tag. Older records without a start time are only in a player\'s own list.'), h('div', { class: 'toolbar' }, mode, reason), body);
  load(true);
}

// ── editing (owner only): number inputs on the cards, one save bar ─────────────────────────
/** The economy numbers as the server reports them: effective, default, and each field's range. Set by the Shop and Catalog tabs. */
let ECO = null;
const edits = new Map();
const flat = (o, prefix = '', out = new Map()) => {
  if (typeof o === 'number') out.set(prefix, o);
  else if (Array.isArray(o)) o.forEach((x, i) => flat(x, prefix ? `${prefix}.${i}` : String(i), out));
  else if (o && typeof o === 'object') for (const [k, x] of Object.entries(o)) flat(x, prefix ? `${prefix}.${k}` : k, out);
  return out;
};
function useEco(e) {
  edits.clear();
  ECO = { eff: flat(e.effective), def: flat(e.defaults), fields: new Map(e.fields.map((f) => [f.path, f])), raw: e.raw, effective: e.effective };
}
const eff = (path) => ECO.eff.get(path);
const saveBar = h('div', { class: 'savebar', hidden: true });
function drawSaveBar(reload) {
  if (!owner()) return;
  const n = edits.size;
  saveBar.hidden = n === 0;
  if (!n) return;
  const reason = h('input', { class: 'grow', placeholder: 'Reason (saved in the audit log)', 'aria-label': 'Reason' });
  saveBar.replaceChildren(
    h('b', null, `${n} change${n === 1 ? '' : 's'}`),
    reason,
    h('button', { class: 'primary', onclick: async () => {
      // Keep what is already stored (the match and chest numbers set in Settings) and merge the edited paths into `n`.
      const prevN = ECO.raw?.n ?? {};
      const n2 = { ...prevN };
      for (const [path, val] of edits) { if (val === ECO.def.get(path)) delete n2[path]; else n2[path] = val; }
      const value = { ...(ECO.raw ?? {}), v: 1 };
      if (Object.keys(n2).length) value.n = n2; else delete value.n;
      const r = await act(() => call('config.set', { doc: 'economy', value, reason: reason.value }), 'Saved: players see it the next time the app loads');
      if (r?.ok) reload();
    } }, 'Save changes'),
    h('button', { onclick: () => { edits.clear(); reload(); } }, 'Discard'));
}
/** An editable number (owner) or its value (support). `kind` picks the plain number, a coin pill or a gem pill. */
function num(path, kind, reload) {
  const val = eff(path);
  const shown = (x) => (kind === 'coin' ? coin(x) : kind === 'gem' ? gem(x) : String(x));
  const f = ECO.fields.get(path);
  if (!owner() || !f || f.lo === f.hi) return shown(val);
  const inp = h('input', { class: 'numin', type: 'number', value: val, min: f.lo, max: f.hi, step: f.dp ? String(10 ** -f.dp) : '1', inputmode: f.dp ? 'decimal' : 'numeric', title: `default ${ECO.def.get(path)}, allowed ${f.lo} to ${f.hi}`, 'aria-label': path });
  const mark = () => inp.classList.toggle('dirty', edits.has(path));
  inp.addEventListener('input', () => {
    const x = inp.value === '' ? NaN : Number(inp.value);
    if (!Number.isFinite(x) || x === val) edits.delete(path); else edits.set(path, x);
    inp.classList.toggle('bad', Number.isFinite(x) && (x < f.lo || x > f.hi));
    mark();
    drawSaveBar(reload);
  });
  const changed = ECO.def.get(path) !== val;
  return h('span', { class: `nin ${kind ?? ''}` }, inp, changed ? h('small', { class: 'was', title: 'shipped default' }, `was ${ECO.def.get(path)}`) : null);
}
/** A labelled row of inputs inside a card. */
const fld = (label, node) => h('label', { class: 'fld' }, h('span', null, label), node);

// ── shop ──────────────────────────────────────────────────────────────────────
async function shopTab(v) {
  loading(v);
  try {
    const [cat, buys] = await Promise.all([call('catalog.get', {}), call('purchases.list', { limit: 50 })]);
    useEco(cat.economy);
    const E = ECO.effective.shop;
    const body = h('div');
    let next = buys.next;
    const buyRows = (r, names) => r.map((x) => [fmt(x.createdAt), playerCell({ uid: x.uid, name: names[x.uid] }), x.productId, pretty(x.grant), x.archerId || '—', x.voidedAt ? `voided ${fmt(x.voidedAt)}` : 'ok']);
    body.append(buys.rows.length ? grid(['When', 'Player', 'Product', 'Grant', 'Archer', 'Status'], buyRows(buys.rows, buys.names)) : h('p', { class: 'muted' }, 'No real-money purchases yet.'));
    const moreBuys = async () => { try { const r = await call('purchases.list', { limit: 50, before: next }); body.querySelector('table')?.tBodies[0].append(...grid([], buyRows(r.rows, r.names)).querySelectorAll('tbody tr')); next = r.next; } catch (e) { say(e.message, 'err'); } };
    const RAR = ['common', 'rare', 'epic', 'legendary'];
    const ed = (rows) => h('div', { class: 'edrows' }, rows.map(([l, node]) => fld(l, node)));
    const pk = (title, kind, rarity, sub, price) => prod({ tile: itemTile(kind, { rarity }), title, sub, price });
    const grp = (title, tiles, note) => h('div', { class: 'card' }, h('h2', null, title), note ?? null, cardGrid(tiles));
    const n = (x) => Number(x).toLocaleString();
    const P = (path, kind) => num(path, kind, show);
    drawSaveBar(show);
    v.replaceChildren(
      saveBar,
      h('p', { class: 'muted' }, owner() ? 'Prices and deal sizes. Change a number and save: the server charges the new price at once, and the app shows it after its next load (an older app build keeps showing the shipped price). Each box says its default and range when you hover it.' : 'What the shop sells today (read only for the support role).'),
      grp('Coin packs (gems → coins)', [
        ...E.coinPacks.map((p, i) => pk(`${n(p.coins)} coins`, 'pack', 'rare', null, ed([['Coins', P(`shop.coinPacks.${i}.coins`, 'coin')], ['Gems', P(`shop.coinPacks.${i}.gems`, 'gem')]]))),
        pk('Coin bundle (daily)', 'pack', 'epic', `${n(E.coinBundle.coins)} coins`, ed([['Coins', P('shop.coinBundle.coins', 'coin')], ['Gems', P('shop.coinBundle.gems', 'gem')]])),
        pk('Refresh the deals', 'pack', 'common', 'once a day', ed([['Gems', P('shop.refreshGems', 'gem')]]))]),
      grp('Wild cards (once a day per rarity)', Object.keys(E.wildCards).map((r) => pk(`${E.wildCards[r].cards} wild cards`, 'card', r, `${RARITY[r] ?? r} archer of your pick`, ed([['Cards', P(`shop.wildCards.${r}.cards`)], ['Gems', P(`shop.wildCards.${r}.gems`, 'gem')]])))),
      grp('Card deals for coins', RAR.filter((r) => E.pickCards[r]).map((r) => pk(`${E.pickCards[r][0]} ${RARITY[r]} cards`, 'card', r, 'pick the archer', ed([['Cards', P(`shop.pickCards.${r}.0`)], ['Coins', P(`shop.pickCards.${r}.1`, 'coin')]])))),
      grp('Card deals for gems', RAR.filter((r) => E.gemCards[r]).map((r) => pk(`${E.gemCards[r][0]} ${RARITY[r]} card`, 'card', r, 'price is per card', ed([['Cards', P(`shop.gemCards.${r}.0`)], ['Gems per card', P(`shop.gemCards.${r}.1`, 'gem')]])))),
      grp('Gear deal (slot 4, coins)', RAR.filter((r) => E.gear[r]).map((r) => pk(`${RARITY[r]} bow or arrow`, 'bow', r, 'the day\'s roll', ed([['Uses', P(`shop.gear.${r}.0`)], ['Coins', P(`shop.gear.${r}.1`, 'coin')]]))), h('p', { class: 'muted sec-note' }, 'Which rarity is rolled stays fixed: ', pretty(cat.deals.gearOdds))),
      grp('Gear packs (gems)', ['bow', 'arrow'].flatMap((kind) => RAR.map((r) => pk(`${RARITY[r]} ${kind}s`, kind, r, 'three stacks', ed([0, 1, 2].flatMap((i) => [[`Stack ${i + 1} uses`, P(`shop.gearPacks.${kind}.${r}.${i}.0`)], ['Gems', P(`shop.gearPacks.${kind}.${r}.${i}.1`, 'gem')]])))))),
      grp('Real-money products', cat.gemPacks.map((p) => pk(`${n(p.gems)} gems`, 'pack', 'legendary', h('code', null, p.id), p.coins ? h('span', { class: 'chips' }, coin(p.coins), p.cards ? h('span', { class: 'chip' }, `${p.cards} cards`) : null) : null)), h('p', { class: 'muted sec-note' }, 'Prices are set in the Play Console, not here.')),
      h('div', { class: 'card' }, h('h2', null, 'Purchases (newest first)'), body));
    attachPager(body.querySelector('table'), { more: moreBuys, hasMore: () => !!next });
  } catch (e) { fail(v, e); }
}

// ── catalog ───────────────────────────────────────────────────────────────────
async function catalogTab(v) {
  loading(v);
  try {
    const c = await call('catalog.get', {});
    useEco(c.economy);
    const E = ECO.effective;
    const P = (path, kind) => num(path, kind, show);
    const ed = (rows) => h('div', { class: 'edrows' }, rows.map(([l, node]) => fld(l, node)));
    const n = c.counts;
    const own = (kind, id) => { const x = n?.[kind]?.[id]; return x ? x : { owned: 0, selected: 0, maxed: 0, equipped: 0 }; };
    const ck = (o) => `${o.owned} / ${o.selected} / ${o.maxed}`;
    const eq = (kind, id) => `${own(kind, id).owned} / ${own(kind, id).equipped}`;
    // Every archer carries its own level table, stats and costs (config/economy `archers.<id>.*`), starting from its rarity's numbers.
    const LEVEL_KEYS = ['upgradeCards', 'upgradeCoins'];
    const lvTable = (id) => h('table', { class: 'lvtbl' }, h('thead', null, h('tr', null, ['Upgrade', 'Cards', 'Coins'].map((t) => h('th', null, t)))),
      h('tbody', null, Array.from({ length: 9 }, (_, i) => h('tr', null, h('td', null, `Lv ${i + 1} → ${i + 2}`), h('td', null, P(`archers.${id}.upgradeCards.${i}`)), h('td', null, P(`archers.${id}.upgradeCoins.${i}`, 'coin'))))));
    /** Copies this archer's level settings (everything but the unlock price) into the boxes of the other archers of its rarity; save to apply. */
    const copyToRarity = (a) => {
      const keys = [...[0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap((i) => LEVEL_KEYS.map((k) => `${k}.${i}`)), 'hp', 'body', 'speed', 'hpStep', 'bodyStep', 'speedStep', 'overflowCoins', 'upgradePoints'];
      let n = 0;
      for (const o of c.archers) {
        if (o.id === a.id || o.rarity !== a.rarity) continue;
        for (const k of keys) {
          const from = `archers.${a.id}.${k}`;
          const box = document.querySelector(`input[aria-label="archers.${o.id}.${k}"]`);
          if (!box) continue;
          box.value = String(edits.has(from) ? edits.get(from) : eff(from));
          box.dispatchEvent(new Event('input'));
        }
        n++;
      }
      say(n ? `Copied into ${n} other ${RARITY[a.rarity]} archers: check the highlighted boxes, then Save changes` : 'No other archers of this rarity', n ? 'ok' : 'err');
    };
    const archerCard = (a) => {
      const m = E.archers[a.id];
      return itemCard({ tile: itemTile('archer', a), title: a.name, tags: [rarityTag(a.rarity)], rows: [
        ['Stats', pretty({ HP: m.hp, Body: m.body, Speed: m.speed })],
        ['Unlock', ed([['Coins', P(`archers.${a.id}.unlockCoins`, 'coin')], ...(m.unlockGems != null ? [['Gems', P(`archers.${a.id}.unlockGems`, 'gem')]] : [])])],
        ['Found in', `tour ${a.unlockTour ?? '—'}`],
        ['Own / sel / max', ck(own('archers', a.id))]],
      foot: h('details', { class: 'lv' }, h('summary', null, 'Levels, stats and rewards'),
        lvTable(a.id),
        h('h3', { class: 'lvh' }, 'Stats at level 1, and per level'),
        ed([['HP', P(`archers.${a.id}.hp`)], ['HP / level', P(`archers.${a.id}.hpStep`)], ['Damage', P(`archers.${a.id}.body`)], ['Damage / level', P(`archers.${a.id}.bodyStep`)], ['Speed', P(`archers.${a.id}.speed`)], ['Speed / level', P(`archers.${a.id}.speedStep`)]]),
        h('h3', { class: 'lvh' }, 'Rewards'),
        ed([['Spare card at max level (coins)', P(`archers.${a.id}.overflowCoins`, 'coin')], ['Points per upgrade', P(`archers.${a.id}.upgradePoints`)]]),
        owner() ? h('button', { class: 'lvcopy', onclick: () => copyToRarity(a) }, `Copy to other ${RARITY[a.rarity]} archers`) : null) });
    };
    const bowCard = (b) => itemCard({ art: artBanner('bow', b), title: b.name, tags: [rarityTag(b.rarity)], rows: [['Stats', ed([['Extra HP', P(`stats.bows.${b.id}.hp`)], ['Speed ×', P(`stats.bows.${b.id}.speed`)]])], ['Own / equipped', eq('bows', b.id)]] });
    const arrowCard = (a) => itemCard({ art: artBanner('arrow', a), title: a.name, tags: [rarityTag(a.rarity)], rows: [['Stats', ed([['Damage ×', P(`stats.arrows.${a.id}.dmg`)], ['Wind ×', P(`stats.arrows.${a.id}.wind`)]])], ['Own / equipped', eq('arrows', a.id)]] });
    const CHEST_RARITY = { basic: 'common', silver: 'rare', gold: 'epic', epic: 'legendary' };
    const chestCard = (x) => itemCard({ art: artBanner('chest', x), title: x.label, tags: [h('span', { class: 'tag' }, x.tier)], rows: [['Opens in', ed([['Minutes', P(`chestMinutes.${x.tier}`)]])], ['Holds', h('span', { class: 'chips' }, coin(x.coins), gem(x.gems), h('span', { class: 'chip' }, `${x.cards} cards`))]] });
    // The game's Tours card (phaser-game/src/scenes/ToursScene.ts): a panel in the tour's colour, the arena painting with the name over it,
    // a TOUR n band, the win reward and the coin multiplier. Colours and arena order mirror TOUR_COLORS and TOURS; change them together.
    const TOUR_LOOK = [
      ['arena_forest', '#3fae5a', '#1f7a3c', '#0f4a22'], ['arena_canyon', '#f0913a', '#c25a1c', '#7a3110'], ['arena_fortress', '#5b7fc4', '#33508f', '#1c2f5c'], ['arena_duel', '#a05ad6', '#6a2f9e', '#3c1660'],
      ['arena_frozen', '#6ec6e8', '#2f7fa8', '#143f5c'], ['arena_ruins', '#e3b95c', '#a8782a', '#5c3d10'], ['arena_volcano', '#e5533a', '#9c2a1c', '#4f130c'], ['arena_sky', '#7f9bff', '#4a5fc4', '#1f2a6b'],
    ];
    const tourCard = (t, i) => {
      const [bg, top, bot, inset] = TOUR_LOOK[i] ?? TOUR_LOOK[0];
      const m = E.match;
      const win = Math.round((m.coinsPerMatch + m.coinsPerWin) * E.tours[i].matchMult);
      return h('div', { class: 'tcard', style: `--ttop:${top};--tbot:${bot};--tinset:${inset}` },
        h('div', { class: 'tart', style: `background-image:linear-gradient(180deg,rgba(0,0,0,0) 55%,rgba(0,0,0,.55)),url(/img/arenas/${bg}.jpg)` }, h('b', null, t.name)),
        h('div', { class: 'tband' }, `TOUR ${i + 1}`),
        h('div', { class: 'tbox' }, h('small', null, 'WIN REWARD'), coin(win)),
        h('div', { class: 'trow' }, h('span', null, 'Coins ×'), P(`tours.${i}.mult`)),
        h('div', { class: 'trow' }, h('span', null, 'Match coins ×'), P(`tours.${i}.matchMult`)),
        h('div', { class: 'tlevel' }, h('span', null, 'Opens at level'), P(`tours.${i}.level`)));
    };
    const section = (title, cards, note) => h('div', { class: 'card' }, h('h2', null, title), note ?? null, cardGrid(cards));
    const reason = h('input', { class: 'grow', placeholder: 'Reason (saved in the audit log)', 'aria-label': 'Reason' });
    drawSaveBar(show);
    v.replaceChildren(
      saveBar,
      h('p', { class: 'muted' }, owner() ? 'Unlock costs, duel stats, chest timers and tour numbers are editable. Duel stats change how a duel plays, so their range is narrow; a change reaches a player the next time their app loads (an older app build keeps the shipped numbers). Hover a box for its default and range.' : 'Read only for the support role.'),
      h('p', { class: 'muted' }, n ? `Ownership counts from ${n.scanned} saves at ${fmt(n.at)}${n.truncated ? ' (stopped at the scan limit, partial)' : ''}.` : 'No ownership counts yet: the nightly job writes them' + (owner() ? ', or press Recount.' : '.')),
      owner() ? h('div', { class: 'toolbar' }, reason, h('button', { onclick: async () => { const r = await act(() => call('catalog.rescan', { reason: reason.value }), 'Counted'); if (r?.ok) show(); } }, 'Recount ownership')) : null,
      section(`Archers (${c.archers.length})`, c.archers.map(archerCard)),
      section(`Bows (${c.bows.length})`, c.bows.map(bowCard)),
      section(`Arrows (${c.arrows.length})`, c.arrows.map(arrowCard)),
      section('Chests', c.chests.map(chestCard), h('p', { class: 'muted sec-note' }, 'What a chest holds is edited in Settings (match and chest numbers).')),
      section('Tours', c.tours.map(tourCard), h('p', { class: 'muted sec-note' }, 'Match rewards now: ', pretty(c.matchRewards), JSON.stringify(c.matchRewards) !== JSON.stringify(c.matchRewardDefaults) ? ' (changed from the defaults in Settings)' : '')),
      h('div', { class: 'card' }, h('h2', null, 'Rewarded ads'), pretty(c.ads)));
  } catch (e) { fail(v, e); }
}

// ── leaderboard ───────────────────────────────────────────────────────────────
async function boardTab(v, week) {
  loading(v);
  try {
    const r = await call('leaderboard.get', week ? { week } : {});
    const pick = h('select', { 'aria-label': 'Week', onchange: (e) => { v.replaceChildren(); boardTab(v, e.target.value); } }, (r.weeks.includes(r.week) ? r.weeks : [r.week, ...r.weeks]).map((w) => h('option', { value: w, ...(w === r.week ? { selected: true } : {}) }, w === r.current ? `${w} (this week)` : w)));
    v.replaceChildren(
      h('div', { class: 'toolbar' }, h('label', null, 'Week ', pick), h('span', { class: 'muted' }, 'Ranked by coins paid by counted wins; bots (grey tag) are rows from server bot accounts.')),
      r.rows.length ? grid(['#', 'Player', 'Coins', 'Wins', 'Level', 'Archer', 'Last win'], r.rows.map((x) => [medal(x.rank), x.bot ? h('span', null, uidLink(x.id, x.name), ' ', botTag()) : uidLink(x.id, x.name), coin(x.coins), x.wins, x.level, x.archer, fmt(x.at)])) : h('p', { class: 'muted' }, 'No rows this week.'));
  } catch (e) { fail(v, e); }
}

// ── dashboard ─────────────────────────────────────────────────────────────────
const SVG = 'http://www.w3.org/2000/svg';
/** A plain polyline sparkline (no chart library); values are numbers from our own rollup. */
function spark(values) {
  const w = 160, hgt = 36, max = Math.max(1, ...values), step = values.length > 1 ? w / (values.length - 1) : 0;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `trend, latest ${values[values.length - 1] ?? 0}`);
  const line = document.createElementNS(SVG, 'polyline');
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', 'var(--accent)');
  line.setAttribute('vector-effect', 'non-scaling-stroke');
  line.setAttribute('stroke-linejoin', 'round');
  line.setAttribute('stroke-width', '2');
  line.setAttribute('points', values.map((x, i) => `${(i * step).toFixed(1)},${(hgt - 3 - (x / max) * (hgt - 6)).toFixed(1)}`).join(' '));
  svg.append(line);
  return svg;
}
const DASH = [
  ['Online matches', (d) => d.matches.online], ['Friend duels', (d) => d.matches.friend], ['New accounts', (d) => d.newAccounts], ['Active players', (d) => d.activePlayers],
  ['New cheat flags', (d) => d.flagsNew], ['New bans', (d) => d.bansNew], ['Purchases', (d) => d.purchases], ['Coins paid by online matches', (d) => d.onlineCoinsPaid],
];
/** "Do the bots still look like players?": counts only, from the server (bots.tells). A failure here must not hide the rest of the dashboard. */
async function botTellsCard() {
  try {
    const t = await call('bots.tells', {});
    const max = Math.max(1, ...t.hours.map((x) => x.playing));
    const on = Object.entries(t.switches).filter(([, x]) => x).map(([k]) => k).join(', ') || 'none';
    return h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Server bots'),
      t.board.alert ? h('p', { class: 'warn' }, `Bots hold ${t.board.botsInTop} of the top ${t.board.topN} on this week\'s board (${Math.round(t.board.share * 100)}%). Above 60% the board starts to look like a bot board.`) : null,
      table([
        ['accounts', `${t.roster.total} (${t.roster.lapsed} stopped playing, ${t.roster.renamed} renamed, ${t.roster.joinedLast30Days} joined in 30 days)`],
        ['right now', `${t.now.playing} playing, ${t.now.inMatch} in a match`],
        [`board ${t.board.week}`, `${t.board.botsInTop} of the top ${t.board.topN} are bots; bots made ${Math.round(t.board.botWinsShare * 100)}% of the wins on the top 100`],
        ['friend requests by bots', `${t.requests.sent} sent, ${t.requests.queued} waiting, ${t.requests.skipped} not sent`],
        ['coins earned by bots', coin(t.earned.total)],
        ['switches on', on],
      ]),
      h('p', { class: 'muted', style: 'margin-bottom:4px' }, 'Bots playing in each of the next 24 hours (UTC hour). It should rise in the evenings of the countries they live in, not stay flat.'),
      h('div', { class: 'tablewrap' }, h('table', null, h('tbody', null,
        h('tr', null, t.hours.map((x) => h('td', { style: 'text-align:center;font-size:11px;padding:2px 4px' }, String(x.hourUtc).padStart(2, '0')))),
        h('tr', null, t.hours.map((x) => h('td', { style: `text-align:center;padding:2px 4px;background:color-mix(in srgb, var(--accent) ${Math.round((x.playing / max) * 70)}%, transparent)` }, String(x.playing))))))));
  } catch (e) {
    return h('p', { class: 'muted' }, 'Server bot figures are not available yet (deploy the newest admin function).');
  }
}
async function dashboardTab(v) {
  v.append(loadingEl());
  try {
    const { days } = await call('stats.range', { days: 30 });
    const day = h('input', { type: 'date', 'aria-label': 'Day to fill in' });
    const why = h('input', { class: 'grow', placeholder: 'Reason (saved in the audit log)', 'aria-label': 'Reason' });
    v.replaceChildren(
      h('p', { class: 'muted' }, 'One row per UTC day, written by the nightly job. Flags and bans totals are as of that run. Crashes, retention and revenue are in the Firebase console (Analytics, Crashlytics, Play Console).'),
      await botTellsCard(),
      days.length
        ? h('div', null,
          h('div', { class: 'stats' }, DASH.map(([label, f]) => h('div', { class: 'stat' }, h('div', { class: 'lab' }, label), h('div', { class: 'val' }, Number(f(days[days.length - 1])).toLocaleString()), spark(days.map(f))))),
          h('div', { class: 'tablewrap' }, h('table', null, h('thead', null, h('tr', null, ['Day', ...DASH.map((x) => x[0]), 'Flags now', 'Bans total'].map((t) => h('th', null, t)))),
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
  v.append(loadingEl());
  try {
    const { rows } = await call('audit.list', { limit: 100 });
    v.replaceChildren(rows.length
      ? h('div', { class: 'tablewrap' }, h('table', null, h('thead', null, h('tr', null, ['When', 'Admin', 'Action', 'Target', 'Reason', 'Change'].map((t) => h('th', null, t)))),
        h('tbody', null, rows.map((r) => h('tr', null, h('td', null, fmt(r.at)), h('td', null, r.adminEmail), h('td', null, r.action), h('td', null, h('code', null, r.target)), h('td', null, r.reason), h('td', null, pretty(r.before), ' → ', pretty(r.after)))))))
      : h('p', { class: 'empty' }, 'No admin actions yet.'));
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
$('envtag').textContent = local ? 'emulator' : 'live';
$('envtag').classList.toggle('live', !local);
$('envtag').hidden = false;

onAuthStateChanged(auth, async (user) => {
  $('app').hidden = true;
  $('signin').hidden = !!user;
  if (!user) return;
  try {
    // A claim granted after the last sign-in only shows up in a refreshed token.
    await user.getIdToken(true);
    const me = await call('whoami');
    role = me.role === 'support' ? 'support' : 'owner';
    $('who-email').textContent = me.email;
    $('who-role').textContent = role;
    $('who').title = `${me.email} (${role})`;
    $('avatar').textContent = (me.email || '?').slice(0, 1).toUpperCase();
    if (!tabs()[tab]) tab = 'dashboard';
    $('app').hidden = false;
    drawTabs();
    show();
  } catch (e) {
    $('signin').hidden = false;
    $('signin-msg').textContent = e?.code === 'functions/permission-denied' ? `${user.email} is not an admin. Sign in with the admin account.` : (e?.message ?? String(e));
    await signOut(auth);
  }
});
