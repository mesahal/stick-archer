# Admin views, Stage 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reorder the admin sidebar and give Shop, Catalog and Games the Players-style look (tiles, tags, pills, cards).

**Architecture:** Page-only change in `site/admin.js` + `site/admin.css`. A few shared DOM builders (`itemTile`, `rarityTag`, `itemCard`, `cardGrid`, `prod`) sit beside the existing `tile`/`playerCell`/`coin`/`gem` helpers; the three tabs are rewritten to use them. No server, game or data change.

**Tech Stack:** Vanilla ES module (`h()` DOM helper, no build), CSS tokens at the top of `admin.css`. Spec: `docs/superpowers/specs/2026-12-21-admin-views-and-editing-design.md` (Stage 1).

## Global Constraints

- Server-sourced text is set with `textContent`/`h()` text nodes, never `innerHTML` (player names are untrusted). `innerHTML` is allowed only for the static SVG glyph strings in this file.
- Use existing CSS tokens (`--surface`, `--border`, `--gold`, …); no new brand hex values outside the rarity tag colours defined once in Task 2.
- Sidebar order: Dashboard, Players, Games, Leaderboard, Shop, Catalog, Audit log; Settings stays on the account block; default tab is Dashboard.
- Deploy is `firebase deploy --project prod --only hosting` only. Never touch `config/*`.

## File Structure

- Modify `site/admin.js`: tab order/default (Task 1), shared builders (Task 2), `catalogTab` (Task 3), `shopTab` (Task 4), `gamesTab` + `paidCell` (Task 5).
- Modify `site/admin.css`: append a "item cards" section (Task 2).
- Create (scratch, not committed) a stubbed-Firebase harness to look at the result (Task 6).
- Docs (Task 6): `Documentation/QA_TEST_PLAN.md`, `Documentation/PROJECT_DOCUMENTATION.md` §3.

---

### Task 1: Sidebar order and default tab

**Files:** Modify `site/admin.js` (`ALL_TABS` ~line 112, `let tab` ~line 117, fallback ~line 802)

**Interfaces:** Produces: `ALL_TABS` key order = sidebar order. `tab` starts as `'dashboard'`.

- [ ] **Step 1: Edit**

```js
const ALL_TABS = { dashboard: 'Dashboard', players: 'Players', games: 'Games', board: 'Leaderboard', shop: 'Shop', catalog: 'Catalog', audit: 'Audit log', config: 'Config' };
```
`let tab = 'dashboard';` and in the sign-in handler `if (!tabs()[tab]) tab = 'dashboard';`. (`config` stays last: it is filtered out of the nav and opens from the account block.)

- [ ] **Step 2: Check** `node --check site/admin.js` → no output. (The file uses top-level await and URL imports, `--check` only parses; use `node --input-type=module --check < site/admin.js`.)
- [ ] **Step 3: Commit** `git commit -am "Admin: sidebar order Dashboard first, open on Dashboard"`

### Task 2: Shared item components and CSS

**Files:** Modify `site/admin.js` (insert after `playerCell`, ~line 301); append to `site/admin.css`.

**Interfaces:** Produces:
- `rarityTag(r: string): HTMLElement`
- `itemTile(kind: 'archer'|'bow'|'arrow'|'chest'|'tour'|'pack'|'card', item: {id?: string, rarity?: string}): HTMLElement`
- `itemCard({ tile, title, tags, rows, foot }): HTMLElement` where `rows` is `[label, node|string|number][]`
- `cardGrid(cards: HTMLElement[]): HTMLElement`
- `prod({ tile, title, sub, price }): HTMLElement` (a compact shop tile)

- [ ] **Step 1: JS** (after `playerCell`):

```js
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
function itemTile(kind, item) {
  if (kind === 'archer') return h('img', { class: 'ptile big', alt: '', loading: 'lazy', width: 44, height: 44, src: ART(item.id) });
  const t = h('span', { class: `itile ${RARITY[item.rarity] ? item.rarity : ''}`, 'aria-hidden': 'true' });
  t.innerHTML = `<svg viewBox="0 0 24 24">${GLYPHS[kind] ?? GLYPHS.pack}</svg>`; // static strings only
  return t;
}
const itemCard = ({ tile: t, title, tags: tg, rows, foot }) => h('div', { class: 'icard' },
  h('div', { class: 'ihead' }, t, h('b', null, title), h('span', { class: 'chips' }, tg ?? [])),
  rows?.length ? table(rows) : null, foot ?? null);
const cardGrid = (cards) => h('div', { class: 'cgrid' }, cards);
const prod = ({ tile: t, title, sub, price }) => h('div', { class: 'prod' }, t, h('div', { class: 'pbody' }, h('b', null, title), sub ? h('small', null, sub) : null), h('div', { class: 'pprice' }, price));
```
(`table` is a later `const`; these functions only run after module init, so ordering is fine.)

- [ ] **Step 2: CSS** (append):

```css
/* item cards: Catalog and Shop */
.cgrid { display:grid; grid-template-columns:repeat(auto-fill, minmax(260px, 1fr)); gap:14px; margin-top:4px; }
.icard, .prod { background:var(--inset); border:1px solid var(--border); border-radius:12px; padding:12px 14px; min-width:0; }
.ihead { display:flex; align-items:center; gap:10px; margin-bottom:8px; flex-wrap:wrap; }
.ihead b { font-family:var(--display); font-weight:600; font-size:16px; margin-right:auto; }
.ptile.big { width:44px; height:44px; border-radius:12px; }
.itile { width:44px; height:44px; flex-shrink:0; border-radius:12px; display:inline-flex; align-items:center; justify-content:center; background:linear-gradient(135deg,#3b6fd6,#1b3f8f); box-shadow:0 0 0 2px #fff, 0 2px 0 2px rgba(14,20,40,.6); }
.itile svg { width:24px; height:24px; stroke:#fff; fill:none; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; }
.itile.rare { background:linear-gradient(135deg,#33b859,#1d7a3a); }
.itile.epic { background:linear-gradient(135deg,#a45be0,#6a2fa8); }
.itile.legendary { background:linear-gradient(135deg,#ffb020,#d9741a); }
.tag.rar { background:rgba(111,176,255,.20); color:#cfe2ff; }
.tag.rar.rare { background:rgba(51,184,89,.22); color:#8be8a6; }
.tag.rar.epic { background:rgba(164,91,224,.26); color:#d9b6ff; }
.tag.rar.legendary { background:rgba(255,176,32,.26); color:#ffd27a; }
.tag.ok { background:var(--ok-soft); color:var(--ok); }
.prod { display:flex; align-items:center; gap:12px; }
.prod .pbody { display:flex; flex-direction:column; min-width:0; margin-right:auto; }
.prod .pbody small { color:var(--muted); }
.prod .pprice { display:flex; flex-direction:column; gap:4px; align-items:flex-end; flex-shrink:0; }
.sec-note { margin:0 0 10px; }
```

- [ ] **Step 3: Check** `node --input-type=module --check < site/admin.js`; commit `"Admin: shared item tile, rarity tag and card builders"`.

### Task 3: Catalog as cards

**Files:** Modify `site/admin.js` `catalogTab` (the `v.replaceChildren(...)` block).

**Consumes:** `catalog.get` shape: `archers[]` `{id,name,rarity,unlockCoins,unlockGems,unlockTour,base:{hp,body,speed},unlockCards}`, `bows[]` `{id,name,rarity,hp,speed}`, `arrows[]` `{id,name,rarity,dmg,wind}`, `chests[]` `{tier,label,minutes,coins,gems,cards}`, `tours[]` `{name,level,mult,matchMult}`, `matchRewards`, `matchRewardDefaults`, `ads`.

- [ ] **Step 1: Replace the cards** after the counts line and Recount toolbar:

```js
const ck = (o) => `${o.owned} / ${o.selected} / ${o.maxed}`;
const archerCard = (a) => { const o = own('archers', a.id); return itemCard({ tile: itemTile('archer', a), title: a.name, tags: [rarityTag(a.rarity)], rows: [
  ['HP', a.base.hp], ['Body damage', a.base.body], ['Arrow speed', a.base.speed],
  ['Unlock', h('span', { class: 'chips' }, coin(a.unlockCoins), a.unlockGems ? gem(a.unlockGems) : null)],
  ['Unlock cards', a.unlockCards], ['Found in tour', a.unlockTour ?? '—'],
  ['Owned / selected / maxed', ck(o)]] }); };
const bowCard = (b) => itemCard({ tile: itemTile('bow', b), title: b.name, tags: [rarityTag(b.rarity)], rows: [['Extra HP', b.hp], ['Speed ×', b.speed], ['Owned / equipped', `${own('bows', b.id).owned} / ${own('bows', b.id).equipped}`]] });
const arrowCard = (a) => itemCard({ tile: itemTile('arrow', a), title: a.name, tags: [rarityTag(a.rarity)], rows: [['Damage ×', a.dmg], ['Wind ×', a.wind], ['Owned / equipped', `${own('arrows', a.id).owned} / ${own('arrows', a.id).equipped}`]] });
const chestCard = (x) => itemCard({ tile: itemTile('chest', { rarity: x.tier === 'epic' ? 'epic' : x.tier === 'gold' ? 'legendary' : x.tier === 'silver' ? 'rare' : 'common' }), title: x.label, tags: [h('span', { class: 'tag' }, x.tier)], rows: [['Opens in', `${x.minutes} min`], ['Coins', coin(x.coins)], ['Gems', gem(x.gems)], ['Cards', x.cards]] });
const tourCard = (t, i) => itemCard({ tile: itemTile('tour', {}), title: t.name, tags: [h('span', { class: 'tag' }, `Tour ${i + 1}`)], rows: [['Unlocks at level', t.level], ['Chest / ad multiplier', `×${t.mult}`], ['Match coin multiplier', `×${t.matchMult}`]] });
const section = (title, cards, note) => h('div', { class: 'card' }, h('h2', null, title), note ?? null, cardGrid(cards));
```
and:

```js
section(`Archers (${c.archers.length})`, c.archers.map(archerCard)),
section(`Bows (${c.bows.length})`, c.bows.map(bowCard)),
section(`Arrows (${c.arrows.length})`, c.arrows.map(arrowCard)),
section('Chests', c.chests.map(chestCard)),
section('Tours', c.tours.map(tourCard), h('p', { class: 'muted sec-note' }, 'Match rewards now: ', pretty(c.matchRewards), JSON.stringify(c.matchRewards) !== JSON.stringify(c.matchRewardDefaults) ? ' (changed from the defaults in Settings)' : '')),
h('div', { class: 'card' }, h('h2', null, 'Rewarded ads'), pretty(c.ads))
```
Chest tier names: confirm against `CHEST_TIERS` in `phaser-game/src/economy/data.ts` while editing; adjust the rarity mapping to the real tier ids.

- [ ] **Step 2: Check + commit** `"Admin: catalog as archer, bow, arrow, chest and tour cards"`.

### Task 4: Shop as product tiles

**Files:** Modify `site/admin.js` `shopTab`.

**Consumes:** `catalog.get` `deals` = `{coinBundle:{gems,coins}, coinPacks:[{coins,gems}], refreshGems, wildCards:{common|rare|epic:{cards,gems}}, pickCards:{rarity:[cards,coins]}, gemCards:{rarity:[cards,gems]}, gear, gearOdds, gearPacks}`, `gemPacks[]` (objects with `id` and details), `purchases.list` rows.

- [ ] **Step 1: Replace the four static cards** (keep the purchases card and pager code) with:

```js
const RAR = ['common', 'rare', 'epic', 'legendary'];
const pk = (title, kind, rarity, sub, price) => prod({ tile: itemTile(kind, { rarity }), title, sub, price });
const grp = (title, tiles, note) => h('div', { class: 'card' }, h('h2', null, title), note ? h('p', { class: 'muted sec-note' }, note) : null, cardGrid(tiles));
```
Groups (each a `grp(...)`):
- **Coin packs** (gems → coins): `d.coinPacks.map((p) => pk(`${p.coins.toLocaleString()} coins`, 'pack', 'rare', null, gem(p.gems)))` plus bundle tile `pk('Coin bundle', 'pack', 'epic', 'Starter offer', gem(d.coinBundle.gems))` with sub `${d.coinBundle.coins.toLocaleString()} coins`; note `Refreshing the deals costs ${d.refreshGems} gems.`
- **Wild cards**: `Object.entries(d.wildCards).map(([r, w]) => pk(`${w.cards} wild cards`, 'card', r, `${RARITY[r]} archer, once a day`, gem(w.gems)))`
- **Card deals for coins**: `RAR.filter((r) => d.pickCards[r]).map((r) => pk(`${d.pickCards[r][0]} ${RARITY[r]} cards`, 'card', r, 'pick the archer', coin(d.pickCards[r][1])))`
- **Card deals for gems**: same over `d.gemCards`, price `gem(...)`, title `${n} ${RARITY[r]} card`.
- **Gear**: `h('div', {class:'card'}, h('h2',null,'Gear deal (slot 4)'), table([['uses, coins', pretty(d.gear)], ['odds', pretty(d.gearOdds)]]))`
- **Real-money products**: `cat.gemPacks.map((p) => pk(p.name ?? p.id, 'pack', 'legendary', h('code', null, p.id), pretty(p.gems ?? p.price ?? p)))`. Look at one real `gemPacks` object (`GEM_PACKS`, `STARTER` in `data.ts`) and show its gems and price fields; do not guess field names.
- Purchases: buyer cell becomes `playerCell({ uid: x.uid, name: names[x.uid] })`; `Grant` stays `pretty`. Chests card removed (now in Catalog).

The intro line becomes: `What the shop sells today. These are the numbers in the deployed code; editing them from here arrives in a later step.`

- [ ] **Step 2: Check + commit** `"Admin: shop as product tiles, buyer shown as a player"`.

### Task 5: Games rows in the Players look

**Files:** Modify `site/admin.js` `gamesTab` (`nm`, row builder) and `paidCell`.

- [ ] **Step 1:** In `gamesTab`:

```js
const nm = (u) => h('span', { class: 'pcell' }, tile({ uid: u, name: r.names[u] }), uidLink(u, r.names[u]), isBot.has(u) ? botTag() : null);
```
Result cell: replace `matchResult(m, r.names)` with `resultCell(m, r.names)`:

```js
const resultCell = (m, names = {}) => {
  if (!m.decided) return h('span', { class: 'tag' }, m.endedAt ? 'ended' : 'open / unrecorded');
  if (!m.winner) return h('span', { class: 'tag bad' }, `disputed (${m.reason || '—'})`);
  return h('span', { class: 'pcell' }, h('span', { class: `tag ${m.reason === 'score' ? 'ok' : 'bad'}` }, m.reason || '—'), `${names[m.winner] || short(m.winner)} won`);
};
```
Keep `matchResult` (used by the player card). Mode cell: `h('span', { class: 'tag' }, m.mode || '—')`.
`paidCell` line becomes `h('div', null, `${name(u)}: ${o.verdict} `, coin(o.coins), ' ', h('span', { class: 'chip' }, `${o.xp} xp`))`.
The archer icon from the spec is dropped for Games: match records carry no archer, and adding it would need a server change.

- [ ] **Step 2: Check + commit** `"Admin: games list shows players like the Players tab"`.

### Task 6: Look at it, QA cases, docs, ship

- [ ] **Step 1: Harness** in the scratchpad (not committed): copy `site/` to `<scratch>/site`, replace the three `https://www.gstatic.com/...` imports with a local `stub.js` exporting `initializeApp`, `getAuth`, `connectAuthEmulator`, `GoogleAuthProvider`, `onAuthStateChanged` (calls back immediately with a fake user whose `getIdToken` resolves), `signInWithPopup`, `signOut`, `getFunctions`, `connectFunctionsEmulator`, and `httpsCallable` returning a function that answers by `action` with mock data (copy shapes from `adminViews.ts`; catalog from `data.ts` values: 20 archers, 7 bows, 8 arrows, 4 chests, 8 tours, deals, gemPacks). Serve with `python3 -m http.server` and open with the Browser pane (`preview_start` with a `url`).
- [ ] **Step 2: Walk** at 1440, 820 and 390 px (`resize_window`): sidebar order and Dashboard landing; Catalog cards (rarity colours, archer art, pills); Shop tiles; Games rows (BOT tag, result chip, payouts); support role hides Settings; no console errors (`read_console_messages`); screenshots.
- [ ] **Step 3: Docs.** `QA_TEST_PLAN.md` §15b: add AD38 (sidebar order and landing), AD39 (Catalog cards), AD40 (Shop tiles), AD41 (Games rows) with expected results, and log the run in §18. `PROJECT_DOCUMENTATION.md` §3 admin row: one sentence, "Stage 1 of editable shop/catalog (2026-12-21): sidebar order and card/tile views; page only", marked 🟡 until deployed and a signed-in screen is seen. Tick the Stage 1 line in the spec.
- [ ] **Step 4: Gate** (nothing in `phaser-game/` or `functions/` changed, but run them on the merged result per CLAUDE.md): `npm run typecheck && npm test` in `phaser-game/`.
- [ ] **Step 5: Ship** per CLAUDE.md §5: merge `admin-views-stage1` into `main`, scan the diff for secrets, `git push origin main`, `firebase deploy --project prod --only hosting`, check `/admin.js` and `/admin.css` return 200, record the deploy (date, hosting only, signed-in screens not exercised) in §3, push that docs commit.
