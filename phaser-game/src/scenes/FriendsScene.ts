import Phaser from 'phaser';
import { levelTitle } from '../economy/data';
import { GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import type { ArcherId } from '../economy/data';
import { DAY_MS } from '../economy/economy';
import { claimableGifts, formatCode, normalizeCode, SOCIAL, SocialDoc } from '../economy/social';
import { social } from '../social';
import { nowMs, profile } from '../state/save';
import { confirm } from '../ui/modals';
import { challengeFriend } from '../ui/invite';
import { crossDeviceOnline } from '../native/platform';
import { buildShell } from '../ui/shell';
import { pinToEdge } from '../ui/view';
import { bodyText, COLORS, CSS, gameLabel, INSET, PANEL, plainLabel } from '../ui/theme';
import { addPanel } from '../ui/paint';
import { askText } from '../ui/askText';
import { archerAvatar, hasOpenModal, makeButton, makeIconButton, tabStrip, toast } from '../ui/widgets';

const ROWS = 5;
/** Lowest row centre that clears the bottom nav bar. */
const MAX_ROW_Y = 860;
const ROW_H = 112;
const LEFT = GAME_W / 2 - 700;
const W = 1400;
/** A redraw within this long of a message shows it again. */
const SAY_SURVIVES_MS = 1_500;

/**
 * The last message shown here. Every friends action answers with the updated friends data, which
 * redraws this screen ~300 ms later and used to wipe the message with it — "Request sent", "No
 * player with that code", "+200 coins" were all gone before they could be read (QA B18).
 */
let lastSay: { text: string; color: string; at: number } | null = null;

/** FRIENDS: friends list, requests + your code, gift inbox (ECONOMY.md §10). */
export class FriendsScene extends Phaser.Scene {
  private tab = 0;
  private page = 0;

  constructor() {
    super('Friends');
  }

  private say(text: string, color: string = CSS.white) {
    lastSay = { text, color, at: Date.now() };
    toast(this, text, color);
  }

  create(data?: { tab?: number; page?: number; noRefresh?: boolean }) {
    buildShell(this, 'Friends');
    if (lastSay && Date.now() - lastSay.at < SAY_SURVIVES_MS) toast(this, lastSay.text, lastSay.color);
    this.tab = data?.tab ?? 0;
    this.page = data?.page ?? 0;
    // Header-row title: moves up with the header on screens narrower than 16:9.
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'FRIENDS', gameLabel(80, CSS.goldTitle)).setOrigin(0.5));
    if (!social.enabled) {
      this.add.text(GAME_W / 2, 480, 'Friends need accounts — not set up in this build', bodyText(30, CSS.secondary, 800)).setOrigin(0.5);
      return;
    }
    tabStrip(this, 150, 200, ['FRIENDS', 'REQUESTS', 'GIFTS'], this.tab, (i) => this.scene.restart({ tab: i, noRefresh: true }));

    const v = social.view;
    if (!v) this.add.text(GAME_W / 2, 480, 'Loading…', bodyText(30, CSS.secondary)).setOrigin(0.5);
    else if (this.tab === 0) this.friendsTab(v);
    else if (this.tab === 1) this.requestsTab(v);
    else this.giftsTab(v);

    // Requests, gifts and presence change underneath us: redraw (debounced). A redraw would destroy
    // an open popup — the CHALLENGE "Waiting for…" one (whose own invite write triggers a change),
    // an incoming challenge, a confirm — so it waits until none is open.
    let queued = false;
    const redraw = () => {
      if (hasOpenModal()) this.time.delayedCall(300, redraw);
      else this.scene.restart({ tab: this.tab, page: this.page, noRefresh: true });
    };
    const off = social.onChange(() => {
      if (queued) return;
      queued = true;
      this.time.delayedCall(300, redraw);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
    if (!data?.noRefresh) void social.refresh();
    // Presence goes stale after 150 s; each refresh also tops up the presence of any friend the server plays.
    this.time.addEvent({ delay: 60_000, loop: true, callback: () => void social.refresh() });
  }

  private nameOf(uid: string) {
    return social.presence[uid]?.name || 'Archer';
  }

  private row(y: number, dim = false) {
    addPanel(this, GAME_W / 2, y, W, ROW_H - 12, dim ? INSET : { ...PANEL, radius: 22 });
  }

  private pager(total: number, y: number, perPage = ROWS) {
    const pages = Math.ceil(total / perPage);
    if (pages <= 1) return;
    this.add.text(GAME_W / 2, y, `${this.page + 1} / ${pages}`, bodyText(24, CSS.secondary, 800)).setOrigin(0.5);
    if (this.page > 0) makeIconButton(this, GAME_W / 2 - 110, y, 'back', 64, () => this.scene.restart({ tab: this.tab, page: this.page - 1, noRefresh: true }));
    if (this.page < pages - 1) makeIconButton(this, GAME_W / 2 + 110, y, 'play', 64, () => this.scene.restart({ tab: this.tab, page: this.page + 1, noRefresh: true }));
  }

  // ── FRIENDS ───────────────────────────────────────────────────────────────
  private friendsTab(v: SocialDoc) {
    const now = nowMs();
    const ids = Object.keys(v.friends).sort((a, b) => Number(social.isOnline(b, now)) - Number(social.isOnline(a, now)) || this.nameOf(a).localeCompare(this.nameOf(b)));
    if (!ids.length) {
      this.add.text(GAME_W / 2, 480, 'No friends yet — share your code on REQUESTS', bodyText(30, CSS.secondary, 800)).setOrigin(0.5);
      return;
    }
    const today = Math.floor(now / DAY_MS);
    const sent = v.giftDay === today ? v.giftedToday : [];
    ids.slice(this.page * ROWS, this.page * ROWS + ROWS).forEach((uid, i) => {
      const y = 300 + i * ROW_H;
      const p = social.presence[uid];
      const online = social.isOnline(uid, now);
      const inMatch = online && p?.state === 'match';
      this.row(y);
      this.add.circle(LEFT + 50, y, 14, !online ? 0x8a8fa3 : inMatch ? COLORS.gold : COLORS.success).setStrokeStyle(3, 0xffffff, 0.8);
      archerAvatar(this, LEFT + 130, y, (p?.archer ?? 'adventurer') as ArcherId, 84);
      this.add.text(LEFT + 200, y - 20, this.nameOf(uid), gameLabel(32)).setOrigin(0, 0.5);
      const status = !online ? 'Offline' : inMatch ? 'In a match' : 'Online';
      const stats = p?.level ? `LV ${p.level} ${levelTitle(p.level)}  ·  Power ${p.power ?? '—'}  ·  ${status}` : status;
      this.add.text(LEFT + 200, y + 22, stats, bodyText(22, CSS.secondary, 800)).setOrigin(0, 0.5);

      const canChallenge = online && !inMatch && crossDeviceOnline();
      const ch = makeButton(this, LEFT + W - 520, y, 240, 76, 'CHALLENGE', () => {
        if (!crossDeviceOnline()) return this.say('Friendly duels need internet play (coming soon)', CSS.danger);
        if (!canChallenge) return this.say(`${this.nameOf(uid)} isn't available`, CSS.danger);
        Sfx.click();
        challengeFriend(this, uid, this.nameOf(uid));
      }, { skin: 'lime', size: 26 });
      if (!canChallenge) ch.setAlpha(0.45);
      const gifted = sent.includes(uid);
      const g = makeButton(this, LEFT + W - 260, y, 220, 76, gifted ? 'SENT' : 'GIFT', () => {
        if (gifted) return;
        void social.gift(uid).then((r) => (r.ok ? this.say(`Gift sent to ${this.nameOf(uid)}`, CSS.gold) : this.say(r.reason, CSS.danger)));
      }, { skin: 'gold', size: 26, icon: gifted ? undefined : 'coin' });
      if (gifted) g.setAlpha(0.45);
      makeIconButton(this, LEFT + W - 70, y, 'close', 56, () =>
        confirm(this, 'REMOVE FRIEND', `Remove ${this.nameOf(uid)} from your friends?`, 'REMOVE', () => {
          void social.remove(uid).then((r) => !r.ok && this.say(r.reason, CSS.danger));
        }),
      );
    });
    this.pager(ids.length, 300 + ROWS * ROW_H);
  }

  // ── REQUESTS ──────────────────────────────────────────────────────────────
  private requestsTab(v: SocialDoc) {
    addPanel(this, GAME_W / 2, 300, W, 110, { ...PANEL, radius: 22, borderColor: '#ffd933' });
    this.add.text(LEFT + 40, 300, 'YOUR CODE', bodyText(24, CSS.secondary, 800)).setOrigin(0, 0.5);
    this.add.text(LEFT + 220, 300, v.code ? formatCode(v.code) : '…', gameLabel(46, CSS.gold)).setOrigin(0, 0.5);
    makeButton(this, LEFT + W - 520, 300, 220, 76, 'COPY', () => {
      void navigator.clipboard?.writeText(formatCode(v.code)).then(() => this.say('Code copied'), () => this.say(formatCode(v.code)));
    }, { skin: 'primary', size: 26 });
    makeButton(this, LEFT + W - 230, 300, 320, 76, 'ADD BY CODE', () => {
      void askText(this, { title: 'ADD BY CODE', hint: "Enter your friend's code", placeholder: 'XXXX-XXXX', maxLength: 12, ok: 'SEND' }).then((raw) => {
        if (!raw || !this.sys.isActive()) return;
        const code = normalizeCode(raw);
        if (!code) return this.say("That isn't a friend code", CSS.danger);
        void social.request({ code }).then((r) => this.say(r.ok ? (r.friends ? "You're now friends!" : 'Request sent') : r.reason, r.ok ? CSS.gold : CSS.danger));
      });
    }, { skin: 'lime', size: 26 });

    let y = 420;
    const incoming = Object.keys(v.requestsIn);
    this.add.text(LEFT, y, incoming.length ? `REQUESTS (${incoming.length})` : 'NO REQUESTS', gameLabel(28, CSS.gold)).setOrigin(0, 0.5);
    y += 70;
    incoming.slice(0, 3).forEach((uid) => {
      this.row(y);
      const p = social.presence[uid];
      archerAvatar(this, LEFT + 70, y, (p?.archer ?? 'adventurer') as ArcherId, 80);
      this.add.text(LEFT + 140, y, `${this.nameOf(uid)}${p?.level ? `  ·  LV ${p.level} ${levelTitle(p.level)}` : ''}`, gameLabel(30)).setOrigin(0, 0.5);
      makeButton(this, LEFT + W - 430, y, 220, 76, 'ACCEPT', () => void social.respond(uid, true).then((r) => this.say(r.ok ? "You're now friends!" : r.reason, r.ok ? CSS.gold : CSS.danger)), { skin: 'lime', size: 26 });
      makeButton(this, LEFT + W - 180, y, 220, 76, 'DECLINE', () => void social.respond(uid, false), { skin: 'primary', size: 26 });
      y += ROW_H;
    });

    const known = new Set([...Object.keys(v.friends), ...Object.keys(v.requestsIn), ...Object.keys(v.requestsOut)]);
    const fit = Math.max(0, Math.floor((MAX_ROW_Y - (y + 80)) / ROW_H) + 1);
    const recent = (profile.recentOpponents ?? []).filter((o) => !known.has(o.uid)).slice(0, fit);
    if (!recent.length) return;
    y += 10;
    this.add.text(LEFT, y, 'RECENT OPPONENTS', gameLabel(28, CSS.gold)).setOrigin(0, 0.5);
    y += 70;
    recent.forEach((o) => {
      this.row(y, true);
      this.add.text(LEFT + 40, y, o.name || 'Archer', plainLabel(30)).setOrigin(0, 0.5).setInteractive({ useHandCursor: true }).on('pointerup', () => this.scene.start('Profile', { uid: o.uid, back: { key: 'Friends', data: { tab: this.tab, noRefresh: true } } }));
      makeButton(this, LEFT + W - 180, y, 220, 76, 'ADD', () => void social.request({ uid: o.uid }).then((r) => this.say(r.ok ? 'Request sent' : r.reason, r.ok ? CSS.gold : CSS.danger)), { skin: 'lime', size: 26 });
      y += ROW_H;
    });
  }

  // ── GIFTS ─────────────────────────────────────────────────────────────────
  private giftsTab(v: SocialDoc) {
    const now = nowMs();
    const gifts = v.inbox.filter((g) => g.expiresAt > now).sort((a, b) => a.expiresAt - b.expiresAt);
    const n = claimableGifts(v, now);
    const done = v.claimDay === Math.floor(now / DAY_MS) ? v.claimedToday : 0;
    this.add.text(LEFT, 300, `${done} / ${SOCIAL.claimsPerDay} collected today`, bodyText(26, CSS.secondary, 800)).setOrigin(0, 0.5);
    // One claim at a time: a quick second tap used to send another claim whose "+0 coins" answer
    // replaced the first one's "+20" (QA B19).
    let claiming = false;
    const btn = makeButton(this, LEFT + W - 210, 300, 380, 86, n ? `COLLECT ALL (${n})` : 'COLLECT ALL', () => {
      if (!n) return this.say(gifts.length ? 'Come back tomorrow for more' : 'No gifts yet');
      if (claiming) return;
      claiming = true;
      void social.claim().then((r) => {
        claiming = false;
        if (!r.ok) return this.say(r.reason, CSS.danger);
        if (!r.coins) return;
        Sfx.coins();
        this.say(`+${r.coins} coins`, CSS.gold);
      });
    }, { skin: 'gold', size: 28, icon: 'coin' });
    if (!n) btn.setAlpha(0.5);
    if (!gifts.length) {
      this.add.text(GAME_W / 2, 520, 'No gifts yet — friends can send you 200 coins a day', bodyText(28, CSS.secondary, 800)).setOrigin(0.5);
      return;
    }
    const per = 4; // rows below the COLLECT bar
    gifts.slice(this.page * per, this.page * per + per).forEach((g, i) => {
      const y = 420 + i * ROW_H;
      this.row(y);
      this.add.image(LEFT + 60, y, 'coin').fitSize(64);
      this.add.text(LEFT + 120, y - 18, `${this.nameOf(g.from)} sent you ${g.amount} coins`, gameLabel(30)).setOrigin(0, 0.5);
      const days = Math.max(1, Math.ceil((g.expiresAt - now) / DAY_MS));
      this.add.text(LEFT + 120, y + 22, `Expires in ${days} d`, bodyText(22, CSS.secondary, 800)).setOrigin(0, 0.5);
    });
    this.pager(gifts.length, 420 + per * ROW_H, per);
  }
}
