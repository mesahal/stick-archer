import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { account } from '../account/account';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ACHIEVEMENTS } from '../economy/data';
import { LEAGUE_MIN_WINS, leaguePrize, untilWeekEnd, weekIndex, type Leaderboard, type LeaderRow } from '../economy/league';
import type { ArcherId } from '../economy/data';
import { profile } from '../state/save';
import { buildShell, goTo, NAV_H } from '../ui/shell';
import { pinToEdge } from '../ui/view';
import { makeScrollList as scrollList } from '../ui/scrollList';
import { bodyText, CSS, gameLabel, INSET, PANEL, plainLabel } from '../ui/theme';
import { addPanel, loadPhoto, profileTileTexture } from '../ui/paint';
import { makeButton, restartWithToast, tabStrip, toast } from '../ui/widgets';

/** RANK (scene key still 'Goals'): the weekly world leaderboard and achievements (docs/ECONOMY.md §9.4). Challenges live on HOME. */
export class GoalsScene extends Phaser.Scene {
  constructor() {
    super('Goals');
  }

  create(data?: { tab?: number }) {
    economy.ensureDaily();
    buildShell(this, 'Goals');
    const tab = data?.tab ?? 0;
    // Header-row title: moves up with the header on screens narrower than 16:9.
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'RANK', gameLabel(80, CSS.goldTitle)).setOrigin(0.5));
    tabStrip(this, 150, 200, ['LEADERBOARD', 'ACHIEVEMENTS'], tab, (i) => this.scene.restart({ tab: i }));
    if (tab === 0) this.leaderboard();
    else this.achievements();
  }

  // ── weekly world leaderboard: coins from verified online wins (economy/league.ts) ──
  private leaderboard() {
    this.add.text(GAME_W / 2 + 700, 202, `Resets in ${untilWeekEnd()}`, bodyText(22, CSS.secondary, 800)).setOrigin(1, 0.5);
    this.add.text(GAME_W / 2, 262, 'Coins won online this week · whole world · top 20 win coins: 1st 5,000 · 2nd 2,500 · 3rd–6th 1,000 · 7th–20th 250', bodyText(22, CSS.tertiary, 800)).setOrigin(0.5);
    this.lastWeekPrize();
    const status = this.add.text(GAME_W / 2, 560, 'Loading…', bodyText(28, CSS.secondary, 800)).setOrigin(0.5);
    void account.readLeaderboard().then((board) => {
      if (!this.sys.isActive() || !status.active) return;
      if (!board) {
        status.setText(account.state.status === 'disabled' ? 'The leaderboard needs an account (not set up in this build)' : 'Couldn’t load the leaderboard — check your connection');
        return;
      }
      if (!board.top.length) status.setText('No ranked coins yet this week.\nWin an online match to top the board!').setAlign('center');
      else status.destroy();
      this.drawBoard(board);
    });
  }

  /**
   * Last week's result (economy/league.ts LEAGUE_PRIZES): when I finished in a paid place and haven't collected,
   * a button pays it. The server reads my place again, so this only decides whether to show the button.
   */
  private lastWeekPrize() {
    if (!economy.leagueClaimable() || !account.state.uid) return;
    const week = weekIndex(Date.now()) - 1;
    void account.readLeaderboard(`w${week}`).then((board) => {
      const me = board?.me;
      if (!me || !this.sys.isActive()) return;
      const coins = me.wins >= LEAGUE_MIN_WINS ? leaguePrize(me.rank) : 0;
      if (coins <= 0) return;
      const btn = makeButton(this, GAME_W / 2 - 40, 202, 360, 64, `LAST WEEK #${me.rank}`, async () => {
        btn.setEnabled(false);
        const r = await economy.claimLeaguePrize(week);
        if (!this.sys.isActive()) return;
        if (!r.ok) {
          btn.setEnabled(true);
          return toast(this, r.reason ?? 'Try again', CSS.danger);
        }
        Sfx.victory();
        toast(this, `+${r.coins} coins`, CSS.gold);
        btn.destroy();
      }, { skin: 'lime', size: 26, price: { text: `${coins}`, icon: 'coin', inline: true } });
    });
  }

  private drawBoard(board: Leaderboard) {
    const myUid = account.state.uid;
    const rowH = 68;
    const gap = 8;
    const top = 300;
    // One wide column that scrolls, so every ranked player can be reached.
    const colW = 1200;
    const bottom = GAME_H - NAV_H - 16;
    // My own row, pinned under the board — only when I'm not already on it (or a nudge when I have no row yet).
    const onBoard = board.top.some((r) => r.uid === myUid);
    const pinH = rowH + 10;
    const showMe = !!board.me && !onBoard;
    const nudge = !board.me && board.top.length > 0;
    const pinned = showMe || nudge;
    const list = scrollList(this, GAME_W / 2 - colW / 2, top, colW, bottom - top - (pinned ? pinH + 16 : 0));
    // Ties share a rank (1 + players with more coins).
    let rank = 0;
    board.top.forEach((r, i) => {
      if (i === 0 || r.coins !== board.top[i - 1]!.coins) rank = i + 1;
      list.content.add(this.boardRow(GAME_W / 2, top + i * (rowH + gap) + rowH / 2, colW, rowH, rank, r, r.uid === myUid));
    });
    list.setContentHeight(board.top.length * (rowH + gap));
    const y = bottom - pinH / 2;
    if (showMe) this.boardRow(GAME_W / 2, y, colW, pinH, board.me!.rank, { ...board.me!, name: `${board.me!.name} (you)` }, true);
    else if (nudge) this.add.text(GAME_W / 2, y, 'Win an online match to get on this week’s board', bodyText(24, CSS.secondary, 800)).setOrigin(0.5);
  }

  private boardRow(x: number, y: number, w: number, h: number, rank: number, r: LeaderRow & { uid?: string }, mine: boolean) {
    const c = this.add.container(x, y);
    const medal = ['#ffd933', '#d8e2f0', '#e0975a'][rank - 1];
    c.add(addPanel(this, 0, 0, w, h, mine ? { ...PANEL, radius: 16, border: 4, borderColor: '#ffd933' } : { ...INSET, radius: 16 }));
    const l = -w / 2;
    c.add(this.add.text(l + 50, 0, String(rank), gameLabel(rank > 99 ? 24 : 32, medal ?? CSS.white)).setOrigin(0.5));
    // My row follows my profile tile (live Google photo / current archer); others show what the
    // server stored at their latest win.
    c.add(this.rowAvatar(l + 126, 0, h - 10, mine ? profile.character : r.archer, mine ? account.state.photoURL : (r.photo ?? null)));
    c.add(this.add.text(l + 176, 0, r.name, plainLabel(28, CSS.white)).setOrigin(0, 0.5).setCrop(0, 0, w - 520, 60));
    c.add(this.add.text(w / 2 - 250, 0, `Lv ${r.level}`, bodyText(22, CSS.tertiary, 800)).setOrigin(1, 0.5));
    c.add(this.add.text(w / 2 - 28, 0, `${(r.coins ?? 0).toLocaleString('en-US')} coins`, gameLabel(30, CSS.gold)).setOrigin(1, 0.5));
    // Tap another player's row to see their profile.
    if (!mine && r.uid) {
      const uid = r.uid;
      const hit = this.add.rectangle(0, 0, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => goTo(this, 'Profile', { uid, back: { key: 'Goals', data: { tab: 0 } } }));
      c.add(hit);
    }
    return c;
  }

  /** Same tile as the header: the Google photo when there is one (swapped in once loaded), else the archer. */
  private rowAvatar(x: number, y: number, size: number, archer: ArcherId, url: string | null) {
    const img = this.add.image(x, y, profileTileTexture(this, size, archer, null));
    img.setOrigin(0.5, size / 2 / img.height);
    if (!url) return img;
    void loadPhoto(url).then((photo) => {
      if (photo && img.scene) img.setTexture(profileTileTexture(this, size, archer, { url, img: photo }));
    });
    return img;
  }

  private achievements() {
    const linked = account.state.status === 'google';
    // One wide column that scrolls, so every achievement can be reached.
    const w = 1200;
    const h = 100;
    const gap = 12;
    const top = 300;
    const list = scrollList(this, GAME_W / 2 - w / 2, top, w, GAME_H - NAV_H - 16 - top);
    ACHIEVEMENTS.forEach((a, i) => {
      const c = this.add.container(GAME_W / 2, top + h / 2 + i * (h + gap));
      list.content.add(c);
      const v = economy.achievementValue(a, linked);
      const done = v >= a.target;
      const claimed = profile.eco.claimedAchievements.includes(a.id);
      c.add(addPanel(this, 0, 0, w, h, claimed ? INSET : { ...PANEL, radius: 20, border: done ? 4 : 3, borderColor: done ? '#5bd980' : 'rgba(255,255,255,0.6)' }));
      c.add(this.add.image(-w / 2 + 56, 0, a.gems ? 'gem' : 'star').fitSize(56).setAlpha(claimed ? 0.5 : 1));
      c.add(this.add.text(-w / 2 + 100, -20, a.text, plainLabel(26, claimed ? CSS.tertiary : CSS.white)).setOrigin(0, 0.5));
      const reward = a.gems ? `${a.gems} gems` : `${a.cards} cards`;
      c.add(this.add.text(-w / 2 + 100, 20, claimed ? 'Claimed' : `${Math.min(v, a.target)} / ${a.target}  ·  ${reward}`, bodyText(20, CSS.secondary, 800)).setOrigin(0, 0.5));
      if (done && !claimed) {
        c.add(makeButton(this, w / 2 - 110, 0, 170, 64, 'CLAIM', () => {
          const r = economy.claimAchievement(a.id, linked);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.coins();
          restartWithToast(this, `+${r.gems ? `${r.gems} gems` : `${r.cards} cards`}`, CSS.gold);
        }, { skin: 'lime', size: 24 }));
      }
    });
    list.setContentHeight(ACHIEVEMENTS.length * (h + gap));
  }
}
