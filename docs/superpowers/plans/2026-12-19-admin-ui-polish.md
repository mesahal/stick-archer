# Admin Panel Game-Theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the admin panel (`/admin`) look and feel like the game: royal-blue navy, gold accents, Lilita One display type, enamel buttons, raised panels, coin/gem chips, toasts and a styled confirm dialog, while staying a dense, readable tool.

**Architecture:** The CSS currently lives inline in `site/admin.html`; move it verbatim to `site/admin.css` first (no visual change), then re-theme it by changing the colour tokens and adding a "game theme" block. JS changes are small and confined to `site/admin.js` (toasts replacing the message bar, a promise-based `ask()` dialog replacing `confirm()`, currency chips, rank medals, environment pill). No server, rules, or config changes.

**Tech Stack:** Static HTML/CSS/ES-module JS on Firebase Hosting (`site/`, no build step), Firebase emulators for verification.

## Global Constraints

- **Single dark royal theme** (matches the game). The old light/dark pair is removed; `color-scheme: dark`. (Owner chose "game-like theme"; the game has no light mode.)
- **Palette comes from `phaser-game/src/ui/theme.ts` and `designs/DESIGN_CONSISTENCY.md` §2:** bg `#0e1a3d`/`#10265a`/`#0a1636`, panel `#2a63c4`→`#1d4aa0`, inset `#16306b`/`#102552`, nav `#0e1a3d`, gold `#ffd933` (title gradient `#fff3a0`→`#ffd933`→`#c9990a`), primary `#4da3ff`→`#1f73d9`, success `#5bd980`→`#258f44`, danger `#ff7070`→`#d63232`, warning `#f28c1a`, gem `#8ba8ff`. No other hex values for brand colours.
- **Display font is Lilita One only for:** brand name, page title (`h1`), sign-in heading, stat values, modal titles. Everything else (tables, inputs, body) stays on the system/Inter stack with `tabular-nums` for numbers.
- **Untrusted text:** everything from the server is set with `textContent` / text nodes via `h()`. Never use `innerHTML` for server data (existing rule in `admin.js` header). The only `innerHTML` allowed is the existing static nav icon.
- **No behaviour change:** do not rename action names, field names, `aria-label`s used by tests, or any `call('…')` argument. Config tab logic is untouched except swapping `confirm()` for `await ask()`.
- **Contrast:** body text ≥ 4.5:1 on its surface; muted text `#b4c0e6` on `#173a82` or darker.
- **Responsive:** keep the existing ≤1024 / ≤760 (drawer) / ≤480 breakpoints; re-verify at 375, 768, 1280 px.
- **Ship rules (CLAUDE.md §5):** work on a branch, merge to `main`, `git push origin main`, `firebase deploy --project prod --only hosting`. Hosting only: do not deploy functions/firestore, do not touch `config/*` documents, do not sign in or write on prod. Check the live `/admin` signed-out only.
- **Commit trailer:** `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## File Structure

| File | Responsibility |
|---|---|
| `site/admin.html` | Markup only after Task 1: links `admin.css`, holds shell DOM (`#signin`, `#app`, `#toasts`) |
| `site/admin.css` (new) | All admin styling: tokens, shell, components, game-theme block, responsive |
| `site/fonts/LilitaOne-Regular.ttf`, `site/fonts/LilitaOne-OFL.txt` (new) | Self-hosted display font and its licence |
| `site/admin.js` | Behaviour: `say()` toasts, `ask()` dialog, `coin()/gem()/medal()` helpers, env pill |
| `Documentation/QA_TEST_PLAN.md` | New admin-UI cases (§15b) and run log (§18) |
| `Documentation/DECISIONS.md` | One entry: admin panel adopts the game theme, single dark theme |
| `Documentation/PROJECT_DOCUMENTATION.md` | §3 status row + deploy record |

## Task 0: Setup and baseline

**Files:** none changed.

- [x] **Step 1: Branch from up-to-date main**

```bash
cd /Users/bs01100/projects/my/stick-archer
git checkout main && git pull --ff-only origin main
git checkout -b admin-game-theme
```

- [x] **Step 2: Check the other admin branches**

Run: `git branch --no-merged main | grep -i admin; git worktree list`
Expected: possibly `claude/admin-panel-gaps-f70570` and `claude/admin-runbook-054d58`. They edit `site/admin.js`/`admin.html`. Do **not** touch those worktrees. If they are unmerged when you reach Task 8, rebase onto `main` after they land; if they are still unmerged then, resolve conflicts by keeping their behaviour changes and re-applying yours (this plan's edits are small and anchored on exact strings). Mention it in the final report.

- [x] **Step 3: Start the local stack and take baseline screenshots**

Use the `admin-local` entry in `.claude/launch.json` (emulators incl. hosting on :5002; needs JDK 21). Then:

```bash
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node functions/scripts/grant-admin.mjs owner@example.com --project demo-stick-archer
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node functions/scripts/grant-admin.mjs support@example.com --role support --project demo-stick-archer
```

Open `http://127.0.0.1:5002/admin`, sign in with the emulator Google popup (`owner@example.com`), and screenshot every tab (Players, Games, Shop, Catalog, Leaderboard, Dashboard, Settings, Audit log) plus the sign-in screen at 1280 and 375 px. Save them in the scratchpad as `before-*.png`. To get data, play/seed a couple of players via the `phaser-game-emulator` launch entry (`?profile=` slots) so lists are not empty.

## Task 1: Extract CSS to `admin.css`, add fonts (no visual change)

**Files:**
- Create: `site/admin.css`, `site/fonts/LilitaOne-Regular.ttf`, `site/fonts/LilitaOne-OFL.txt`
- Modify: `site/admin.html` (remove inline `<style>…</style>`, add `<link>`)

**Produces:** stylesheet `/admin.css`; font files at `/fonts/…`.

- [x] **Step 1: Copy font + licence**

```bash
mkdir -p site/fonts
cp phaser-game/public/assets/fonts/LilitaOne-Regular.ttf phaser-game/public/assets/fonts/LilitaOne-OFL.txt site/fonts/
```

- [x] **Step 2: Move the CSS verbatim**

Take everything between `<style>` and `</style>` in `site/admin.html` (the block starts with `:root { color-scheme:light dark; …` and ends with the `@media (max-width:480px) { … }` rule) and write it, unchanged and without the tags, to `site/admin.css`. Replace the whole `<style>…</style>` element in `admin.html` with:

```html
<link rel="stylesheet" href="/admin.css">
```

(`firebase.json` already serves `/admin**` with `no-store`, so the stylesheet is never stale.)

- [x] **Step 3: Verify nothing changed**

Reload `/admin`, sign in, and compare each tab to the `before-*` shots. Expected: pixel-identical. Console: no 404s (`read_console_messages`).

- [x] **Step 4: Commit**

```bash
git add site/admin.css site/admin.html site/fonts
git commit -m "admin: move styles to admin.css, self-host Lilita One

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

## Task 2: Game tokens, shell and sign-in

**Files:**
- Modify: `site/admin.css` (the first two `:root` rules; `.side`, `.brand`, `.nav`, `.topbar`, `#signin`; the 480px `#envtag` rule)
- Modify: `site/admin.js` (env pill, near `$('envtag').hidden = !local;`)
- Modify: `site/admin.html` (`#signin` heading, `#envtag` text)

- [x] **Step 1: Replace the tokens**

In `admin.css`, delete the line beginning `@media (prefers-color-scheme: dark) { :root {` and replace the first `:root { color-scheme:light dark; … }` rule with exactly:

```css
/* Tokens mirror phaser-game/src/ui/theme.ts (ROYAL / COLORS). Change both together. */
:root {
  color-scheme: dark;
  --bg:#0e1a3d; --nav:#0a1432;
  --surface:#173a82; --surface-2:#102552; --inset:#102552;
  --border:rgba(111,176,255,.30); --border-strong:rgba(255,255,255,.85);
  --text:#f2f6ff; --muted:#b4c0e6;
  --gold:#ffd933; --gold-top:#ffe066; --gold-bot:#e6b800; --gold-ink:#0e1428;
  --blue-top:#4da3ff; --blue-bot:#1f73d9;
  --accent:#ffd933; --accent-2:#e6b800; --accent-soft:rgba(255,217,51,.14);
  --side:#0a1432;
  --danger:#ff7070; --danger-soft:rgba(242,63,63,.18);
  --ok:#5bd980; --ok-soft:rgba(51,184,89,.18);
  --warn:#f28c1a; --warn-soft:rgba(242,140,26,.18);
  --gem:#8ba8ff;
  --shadow:0 2px 0 rgba(6,14,36,.55), 0 8px 24px rgba(4,10,28,.35);
  --ring:0 0 0 3px rgba(255,217,51,.35);
  --r:14px; --sw:248px; --sw-c:68px;
  --display:'Lilita One','Trebuchet MS',system-ui,sans-serif;
}
@font-face { font-family:'Lilita One'; src:url('/fonts/LilitaOne-Regular.ttf') format('truetype'); font-display:swap; }
```

- [x] **Step 2: Append the shell block to the end of `admin.css`**

```css
/* ===== game theme: shell ===== */
body { background:radial-gradient(1100px 520px at 72% -8%, #2456b8 0%, rgba(36,86,184,0) 62%), linear-gradient(180deg,#10265a 0%,#0a1636 100%) fixed; }
.side { background:var(--nav); border-right:1px solid var(--border); }
.brand span { font-family:var(--display); font-size:19px; font-weight:400; letter-spacing:.02em; background:linear-gradient(180deg,#fff3a0,#ffd933 55%,#c9990a); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(0 2px 0 rgba(14,20,40,.7)); }
.brand img { box-shadow:0 0 0 2px rgba(255,255,255,.85), 0 4px 12px rgba(0,0,0,.4); }
.nav button { color:var(--muted); }
.nav button:hover { background:rgba(111,176,255,.12); color:#fff; border-color:transparent; }
.nav button.on { color:#fff; background:linear-gradient(180deg,rgba(77,163,255,.30),rgba(31,115,217,.18)); box-shadow:inset 0 0 0 1px rgba(111,176,255,.45); }
.nav button.on::before { background:linear-gradient(180deg,var(--gold-top),var(--gold-bot)); width:4px; }
.nav button.on svg { color:var(--gold); }
.avatar { background:linear-gradient(180deg,var(--gold-top),var(--gold-bot)); color:var(--gold-ink); box-shadow:0 0 0 2px rgba(255,255,255,.85); }
.topbar { background:color-mix(in srgb, var(--nav) 88%, transparent); border-bottom:1px solid var(--border); }
.topbar h1 { font-family:var(--display); font-weight:400; font-size:24px; letter-spacing:.02em; background:linear-gradient(180deg,#fff3a0,#ffd933 55%,#c9990a); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(0 2px 0 rgba(14,20,40,.7)); }
#envtag { background:rgba(111,176,255,.18); color:var(--text); }
#envtag.live { background:var(--warn-soft); color:var(--warn); box-shadow:inset 0 0 0 1px var(--warn); text-transform:uppercase; letter-spacing:.08em; }
#signin { background:linear-gradient(180deg,#2a63c4,#1d4aa0); border:3px solid var(--border-strong); border-radius:26px; box-shadow:0 0 0 1px rgba(14,20,40,.6), 0 18px 48px rgba(4,10,28,.55), inset 0 2px 0 rgba(111,176,255,.7); }
#signin h1 { font-family:var(--display); font-weight:400; font-size:30px; margin:6px 0 4px; background:linear-gradient(180deg,#fff3a0,#ffd933 55%,#c9990a); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(0 2px 0 rgba(14,20,40,.7)); }
#signin .muted { color:rgba(255,255,255,.85); }
#signin .brand img { width:64px; height:64px; border-radius:18px; }
```

- [x] **Step 3: Sign-in heading markup**

In `admin.html` replace

```html
  <div class="brand"><img src="/icon.png" alt=""><span>Stick Archer admin</span></div>
```
with
```html
  <div class="brand"><img src="/icon.png" alt=""></div>
  <h1>Stick Archer admin</h1>
```

- [x] **Step 4: Environment pill (live vs emulator)**

In `admin.js` replace `$('envtag').hidden = !local;` with:

```js
$('envtag').textContent = local ? 'emulator' : 'live';
$('envtag').classList.toggle('live', !local);
$('envtag').hidden = false;
```

In `admin.css` change the 480px rule `#envtag { display:none; }` to `#envtag:not(.live) { display:none; }` so the LIVE marker is never hidden on phones.

- [x] **Step 5: Verify**

Reload at 1280 and 375 px. Expected: navy gradient page, dark nav with gold active bar, gold display title, sign-in as a raised royal panel (sign out first to see it), `emulator` pill (and, by temporarily running `document.getElementById('envtag').classList.add('live')`, the orange LIVE look). No console errors.

- [ ] **Step 6: Commit**

```bash
git add site/admin.css site/admin.html site/admin.js
git commit -m "admin: game colour tokens, shell, sign-in, live/emulator pill

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

## Task 3: Components (CSS only)

**Files:** Modify `site/admin.css` (append).

- [x] **Step 1: Append the component block**

```css
/* ===== game theme: components ===== */
/* raised panels */
.card, .stat, .toolbar, .tablewrap { background:linear-gradient(180deg,#1b3f8c,#153579); border:1px solid var(--border); box-shadow:var(--shadow), inset 0 1px 0 rgba(255,255,255,.12); }
.card .tablewrap { background:none; border:0; border-top:1px solid var(--border); box-shadow:none; }
h2 { color:#fff; }
h3 { color:var(--muted); }
code { background:var(--inset); border-color:var(--border); color:#dbe6ff; }
.lead, .muted, label { color:var(--muted); }
a { color:#8fc1ff; }

/* controls: recessed plates */
button, select, input, textarea { background:var(--inset); border-color:var(--border); color:var(--text); }
input:hover, select:hover, textarea:hover { border-color:rgba(111,176,255,.6); }
input:focus, select:focus, textarea:focus { border-color:var(--gold); box-shadow:var(--ring); }
button:focus-visible { box-shadow:var(--ring); }
select { background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23b4c0e6' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E"); }

/* enamel buttons */
button { background:linear-gradient(180deg,rgba(255,255,255,.10),rgba(255,255,255,.04)); border-color:var(--border); box-shadow:0 2px 0 rgba(6,14,36,.55); }
button:hover { background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,.07)); border-color:rgba(111,176,255,.6); }
button:active { transform:translateY(2px); box-shadow:0 0 0 rgba(6,14,36,.55); }
button.primary { background:linear-gradient(180deg,var(--gold-top),var(--gold-bot)); color:var(--gold-ink); border:1px solid #c9990a; box-shadow:0 2px 0 #8a6a05, inset 0 1px 0 rgba(255,255,255,.55); text-shadow:0 1px 0 rgba(255,255,255,.35); }
button.primary:hover { filter:brightness(1.06); background:linear-gradient(180deg,var(--gold-top),var(--gold-bot)); }
button.danger { background:linear-gradient(180deg,rgba(255,112,112,.22),rgba(214,50,50,.22)); color:#ffb4b4; border-color:rgba(255,112,112,.6); }
button.danger:hover, button.danger.solid { background:linear-gradient(180deg,#ff7070,#d63232); border-color:#a62222; color:#fff; box-shadow:0 2px 0 #7a1515; }
.nav button, .iconbtn { box-shadow:none; background:none; }
.nav button:active, .iconbtn:active { transform:none; }

/* switch */
input.switch { background:#2b3350; }
input.switch:checked { background:linear-gradient(180deg,#5bd980,#258f44); }

/* tables */
th { background:rgba(10,22,54,.6); color:var(--muted); position:sticky; top:0; z-index:1; }
.tablewrap { max-height:72vh; }
th, td { border-bottom-color:rgba(111,176,255,.16); }
tbody tr:nth-child(even) { background:rgba(10,22,54,.22); }
tbody tr:hover { background:rgba(255,217,51,.07); }
table.kv tbody tr:nth-child(even), table.kv tbody tr:hover { background:none; }
.empty { color:var(--muted); }

/* badges and chips */
.tag { background:rgba(111,176,255,.20); color:#cfe2ff; }
.tag.bot { background:var(--ok-soft); color:var(--ok); }
.tag.bad { background:var(--danger-soft); color:var(--danger); }
.chip { background:var(--inset); border-color:var(--border); }
.cur { display:inline-flex; align-items:center; gap:6px; font-variant-numeric:tabular-nums; }
.cur::before { content:""; width:14px; height:14px; flex-shrink:0; border-radius:50%; background:radial-gradient(circle at 35% 30%,#fff3a0,#ffd933 55%,#c9990a); box-shadow:0 0 0 1.5px #8a6a05; }
.cur.gem::before { border-radius:3px; transform:rotate(45deg) scale(.78); background:linear-gradient(135deg,#d7e2ff,#6b8cff 55%,#3b55c9); box-shadow:0 0 0 1.5px #27388f; }
.rank { display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px; border-radius:50%; font-weight:700; color:var(--gold-ink); box-shadow:0 0 0 2px rgba(255,255,255,.8); }
.rank.r1 { background:linear-gradient(180deg,#ffe066,#e6b800); }
.rank.r2 { background:linear-gradient(180deg,#f3f6fb,#aab4c8); }
.rank.r3 { background:linear-gradient(180deg,#f0b27a,#b86b2e); }

/* stat tiles */
.stat .lab { color:var(--muted); }
.stat .val { font-family:var(--display); font-weight:400; font-size:30px; letter-spacing:.01em; color:#fff; text-shadow:0 2px 0 rgba(14,20,40,.6); }

/* pager */
.pager button.on { background:linear-gradient(180deg,var(--gold-top),var(--gold-bot)); color:var(--gold-ink); border-color:#c9990a; }

/* loading */
.loading::before { border-color:rgba(255,255,255,.2); border-top-color:var(--gold); }
p.warn { background:var(--warn-soft); }
```

- [x] **Step 2: Verify every tab**

Walk Players (list, find a player → card with Economy/Actions), Games, Shop, Catalog, Leaderboard, Dashboard, Settings, Audit log at 1280 px and 375 px. Check: table header sticks while scrolling a long list; inputs show a gold focus ring (Tab through one form); the Save/Find buttons are gold, Ban is red; switch toggles green; text readable everywhere (no dark-on-dark). Use `javascript_tool` for one computed-style spot check: `getComputedStyle(document.querySelector('.card')).backgroundImage` contains `linear-gradient`.

- [x] **Step 3: Commit**

```bash
git add site/admin.css
git commit -m "admin: game-style components (panels, enamel buttons, tables, chips, stat tiles)

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

## Task 4: Toasts replace the message bar

**Files:**
- Modify: `site/admin.html` (`#msg` → `#toasts`)
- Modify: `site/admin.js` (`say`)
- Modify: `site/admin.css`

**Produces:** `say(text, kind)` keeps its signature (`kind` is `'ok'` or `'err'`; empty `text` clears all toasts). Every existing caller works unchanged.

- [x] **Step 1: Markup**

In `admin.html` delete `      <div id="msg" role="status"></div>` and, just before `<script type="module" src="/admin.js"></script>`, add:

```html
<div id="toasts" class="toasts" aria-live="polite"></div>
```

- [x] **Step 2: Replace `say()` in `admin.js`**

Replace the whole existing function

```js
function say(text, kind = 'ok') {
  const m = $('msg');
  m.replaceChildren(text ? h('p', { class: kind }, text) : '');
}
```
with
```js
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
```

- [x] **Step 3: CSS**

In `admin.css` delete the five `#msg…` rules (`#msg:empty`, `#msg`, `#msg p`, `#msg p.ok`, `#msg p.err` lines) and append:

```css
/* toasts */
.toasts { position:fixed; right:16px; top:76px; z-index:60; display:flex; flex-direction:column; gap:10px; width:min(380px, calc(100vw - 32px)); pointer-events:none; }
.toast { pointer-events:auto; display:flex; align-items:flex-start; gap:10px; padding:11px 8px 11px 14px; border-radius:14px; font-weight:550; background:linear-gradient(180deg,#1b3f8c,#153579); border:1px solid var(--border); box-shadow:0 10px 30px rgba(4,10,28,.5); animation:toast-in .18s ease-out; }
.toast span { flex:1; overflow-wrap:anywhere; }
.toast.ok { border-left:5px solid var(--ok); }
.toast.err { border-left:5px solid var(--danger); background:linear-gradient(180deg,#4a1d3a,#34162f); }
.toast-x { min-height:26px !important; min-width:26px; padding:0 !important; font-size:18px; line-height:1; color:var(--muted); }
@keyframes toast-in { from { opacity:0; transform:translateY(-6px); } to { opacity:1; transform:none; } }
@media (max-width:760px) { .toasts { top:auto; bottom:calc(12px + env(safe-area-inset-bottom)); right:12px; } }
```

- [x] **Step 4: Verify**

On the Players tab press **Find** with an unknown uid → red toast stays and has a working ×; grant 1 coin with a reason on a real player → green toast that disappears in ~5 s; `document.getElementById('msg')` is `null`; trigger 6 errors quickly (repeat Find) → at most 4 toasts remain.

- [x] **Step 5: Commit**

```bash
git add site/admin.html site/admin.js site/admin.css
git commit -m "admin: toasts instead of the inline message bar

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

## Task 5: Styled confirm dialog replaces `confirm()`

**Files:** Modify `site/admin.js`, `site/admin.css`.

**Produces:** `ask(title: string, body: string, okLabel?: string, danger?: boolean): Promise<boolean>`.

- [x] **Step 1: Add `ask()` to `admin.js`** (directly after `say()`)

```js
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
```

- [x] **Step 2: Replace the three `confirm(` call sites**

1. Reset device lock (the `onclick` of the `'Reset device lock'` button). Replace
`onclick: () => confirm('Release the device lock? The next device to open the game takes the account; nobody is signed out now.') && run('players.resetDevice', {}, 'Device lock released')`
with
`onclick: async () => (await ask('Release the device lock?', 'The next device to open the game takes the account; nobody is signed out now.', 'Release lock')) && run('players.resetDevice', {}, 'Device lock released')`

2. Ban. Replace
`onclick: () => confirm('Ban this account? They cannot use the economy or join online matches.') && run('players.ban', {}, 'Banned')`
with
`onclick: async () => (await ask('Ban this account?', 'They cannot use the economy or join online matches.', 'Ban', true)) && run('players.ban', {}, 'Banned')`

3. Economy reset. Replace
`onclick: () => confirm('Put every economy number back to the built-in default?') && act(`
with
`onclick: async () => (await ask('Reset all economy numbers?', 'Every number goes back to the built-in default.', 'Reset all', true)) && act(`
(leave the rest of that line, `… ).then((r) => r?.ok && configTab(v.replaceChildren() || v)) }, 'Reset all to defaults'))) : null,`, unchanged).

Then `grep -n "confirm(" site/admin.js` must print nothing except the variable `confirmBox` lines (the typed "GO LIVE" box is a different, kept safeguard).

- [x] **Step 3: CSS** (append to `admin.css`)

```css
/* confirm dialog */
.modal-scrim { position:fixed; inset:0; z-index:80; display:flex; align-items:center; justify-content:center; padding:16px; background:rgba(4,10,28,.66); backdrop-filter:blur(3px); -webkit-backdrop-filter:blur(3px); }
.modal { width:min(420px, 100%); padding:22px 22px 18px; border-radius:24px; background:linear-gradient(180deg,#2a63c4,#1d4aa0); border:3px solid var(--border-strong); box-shadow:0 0 0 1px rgba(14,20,40,.6), 0 24px 60px rgba(4,10,28,.6), inset 0 2px 0 rgba(111,176,255,.7); animation:toast-in .15s ease-out; }
.modal h2 { font-family:var(--display); font-weight:400; font-size:24px; margin:0 0 8px; color:#fff3a0; text-shadow:0 2px 0 rgba(14,20,40,.7); }
.modal p { color:rgba(255,255,255,.9); margin:0 0 18px; }
.modal-actions { display:flex; justify-content:flex-end; gap:10px; }
```

- [x] **Step 4: Verify**

On a player card: **Ban** → dialog with red "Ban" and focus on **Cancel**; Cancel/Esc/click-outside do nothing (no network call: `read_network_requests` shows no `admin` POST); confirm → toast "Banned" and the card reloads. Tab cycles only between the two buttons; focus returns to the Ban/Unban button afterwards. **Reset device lock** and **Reset all to defaults** (Settings) behave the same. At 375 px the dialog fits.

- [x] **Step 5: Commit**

```bash
git add site/admin.js site/admin.css
git commit -m "admin: styled confirm dialog replaces window.confirm

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

## Task 6: Currency chips and rank medals

**Files:** Modify `site/admin.js`.

**Produces:** `coin(n)`, `gem(n)`, `medal(rank)`; `grid()` right-aligns these cells.

- [x] **Step 1: Helpers.** After the `short` helper near the top of `admin.js`, add:

```js
const cur = (kind, n) => h('span', { class: `cur ${kind}` }, Number(n ?? 0).toLocaleString());
const coin = (n) => cur('coin', n);
const gem = (n) => cur('gem', n);
/** Gold, silver and bronze discs for the top three; plain number after that. */
const medal = (rank) => (rank >= 1 && rank <= 3 ? h('span', { class: `rank r${rank}` }, rank) : rank);
```

- [x] **Step 2: Make `grid()` treat chips as numbers.** Replace

```js
  const numCol = (i) => rows.length > 0 && typeof rows[0][i] === 'number';
  const cell = (c) => (c == null ? '—' : typeof c === 'number' ? c.toLocaleString() : c);
```
with
```js
  const isNum = (c) => typeof c === 'number' || !!c?.classList?.contains('cur');
  const numCol = (i) => rows.length > 0 && isNum(rows[0][i]);
  const cell = (c) => (c == null ? '—' : typeof c === 'number' ? c.toLocaleString() : c);
```
and replace `h('td', typeof c === 'number' ? { class: 'num' } : null, cell(c))` with `h('td', isNum(c) ? { class: 'num' } : null, cell(c))`.

- [x] **Step 3: Use them.**
  - Players list: replace `p.level, p.coins, p.gems,` with `p.level, coin(p.coins), gem(p.gems),`.
  - Leaderboard: replace `[x.rank, ` with `[medal(x.rank), ` and `: uidLink(x.id, x.name), x.coins,` with `: uidLink(x.id, x.name), coin(x.coins),`.

- [x] **Step 4: Verify.** Players list shows a gold coin dot and blue gem diamond, right-aligned, header aligned right too; Leaderboard top three show gold/silver/bronze discs; rows past 3 show plain numbers; pagination still works (the MutationObserver pager is untouched).

- [x] **Step 5: Commit**

```bash
git add site/admin.js
git commit -m "admin: coin/gem chips and rank medals

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

## Task 7: Per-screen review pass (fix what looks wrong)

**Files:** Modify `site/admin.css` (and `admin.js` only if a screen needs a class).

- [x] **Step 1: Review against this checklist**, at 1280 and 375 px, as owner and as support (`support@example.com`: Settings must be absent):
  1. Sign-in: panel centred, logo, gold title, error text readable (`#signin-msg` uses `.err` → light red on blue; if it fails contrast, add `#signin .err { color:#ffd0d0; }`).
  2. Players: toolbar controls align; player card's Economy/Actions rows wrap cleanly; Ban/Unban red; `.tag` badges legible.
  3. Games, Shop, Catalog: wide tables scroll inside `.tablewrap`, sticky header works inside cards.
  4. Dashboard: tile value font loads (Lilita One visible); sparkline stroke is gold (it uses `var(--accent)`); table below readable.
  5. Settings: every `.card` has consistent spacing; switches, number inputs (`style="width:…"` inline) and textareas readable; the GO LIVE box and Save buttons clear; hint `p.warn` banners legible.
  6. Audit log: chips (`pretty()`) legible; long reason text wraps.
  7. Keyboard: Tab order sensible, gold focus ring visible on every control, including nav buttons (add `.nav button:focus-visible { box-shadow:inset 0 0 0 2px var(--gold); }` if not).
  8. Phone: drawer opens/closes (scrim, Esc), toasts at bottom, modal fits, no horizontal page scroll (`document.documentElement.scrollWidth <= innerWidth` via `javascript_tool`).
  9. `prefers-reduced-motion` still disables animations (existing rule; confirm toasts/modal respect it).

- [x] **Step 2: Fix each failure** with the smallest CSS change, re-screenshot, and save `after-*.png`.

- [x] **Step 3: Commit**

```bash
git add site/admin.css site/admin.js
git commit -m "admin: per-screen visual fixes from the review pass

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

## Task 8: Docs, QA, gate, ship

**Files:** Modify `Documentation/QA_TEST_PLAN.md`, `Documentation/DECISIONS.md`, `Documentation/PROJECT_DOCUMENTATION.md`.

- [x] **Step 1: QA cases.** In `Documentation/QA_TEST_PLAN.md` §15b add (continue the AD numbering; look up the next free number first):

| ID | Pri | Where | Steps | Expected |
|---|---|---|---|---|
| ADn | P1 | E | Open `/admin` signed out, then sign in | Royal-blue sign-in panel with gold title; after sign-in navy shell, gold active-nav bar, gold page title |
| ADn+1 | P1 | E | Trigger a refused action, then a successful grant | Red toast stays until ×; green toast disappears after ~5 s; no inline message bar |
| ADn+2 | P0 | E | Ban a player; cancel via Cancel, Esc, click outside; then confirm | Cancel paths send no request; confirm bans and toasts "Banned"; focus returns to the button; same for Reset device lock and Reset all economy numbers |
| ADn+3 | P2 | E | Players list and Leaderboard | Coin/gem chips right-aligned; top three ranks as gold/silver/bronze discs |
| ADn+4 | P2 | E | 375 px phone width, every tab | Drawer works, no horizontal page scroll, toasts bottom, dialog fits |

- [x] **Step 2: DECISIONS.md entry** (date 2026-12-19): the admin panel adopts the game's royal-blue/gold theme with a single dark theme (the old light/dark pair was dropped because the game has none); tokens mirror `phaser-game/src/ui/theme.ts` and must be changed together; Lilita One is used for titles only so tables stay readable; styles moved to `site/admin.css`. **How to apply:** new admin UI uses the tokens in `admin.css`; do not add brand hex values elsewhere.

- [x] **Step 3: PROJECT_DOCUMENTATION.md §3.** Add/adjust the admin-panel row noting the game theme (✅ only for what was verified; say what was not, e.g. support-role view if not walked, real phone).

- [x] **Step 4: Gate on the merged result**

```bash
git fetch origin && git rebase origin/main   # resolve conflicts per Task 0 Step 2
cd phaser-game && npm run typecheck && npm test
```
Expected: both pass (nothing in `phaser-game/` changed). `functions/` is untouched, so no emulator tests are required. Re-run the Task 7 checklist quickly on the rebased result.

- [x] **Step 5: Secrets scan, merge, push**

```bash
git diff origin/main --stat | grep -Ei '\.env|keystore|service-account' || echo "clean"
git checkout main && git merge --no-ff admin-game-theme -m "Merge admin-game-theme: game-styled admin panel"
git push origin main
git branch -d admin-game-theme
```

- [ ] **Step 6: Deploy hosting only**

```bash
firebase deploy --project prod --only hosting
```
Never `--project default`. Then open the live `/admin` **signed out** only and confirm: the sign-in panel renders, `/admin.css` and `/fonts/LilitaOne-Regular.ttf` return 200 (`read_network_requests`), no console errors. Do not sign in, grant, ban or write anything on prod. If the deploy errors or the page is broken: stop, do not retry blindly, report what is broken (previous release can be restored from the Hosting console).

- [ ] **Step 7: Record the deploy.** In `PROJECT_DOCUMENTATION.md` §3 note the date, "hosting: admin game theme", and what was **not** exercised live (signed-in screens, support role on prod). Add the run to QA §18 (date, branch, environment: emulator + browser pane, cases ADn–ADn+4 pass/fail counts, what was not run). Commit and push:

```bash
git add Documentation && git commit -m "Docs: record the admin game-theme deploy

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" && git push origin main
```

- [ ] **Step 8: Report** what was merged, pushed and deployed, what was not (signed-in prod UI, real phone), and any conflict handled with the other admin branches.

## Self-Review (done)

- **Coverage:** tokens/palette (T2), font (T1/T2), shell + sign-in + live pill (T2), buttons/cards/tables/badges/stat tiles/pager (T3), toasts (T4), confirm dialog (T5), currency chips + rank medals (T6), per-screen/responsive/a11y review (T7), docs/QA/ship (T8). Light theme intentionally dropped (Global Constraints).
- **Placeholders:** none; ADn numbers are "next free in §15b", which the engineer looks up.
- **Consistency:** `say`, `ask`, `coin`, `gem`, `medal`, `isNum` names match across tasks; `.cur`, `.rank`, `.toast`, `.modal*`, `#toasts`, `#envtag.live` are defined where used.
