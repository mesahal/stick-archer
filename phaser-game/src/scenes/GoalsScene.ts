import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { account } from '../account/account';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ACHIEVEMENTS } from '../economy/data';
import { LEADERBOARD_SIZE, untilWeekEnd, type Leaderboard, type LeaderRow } from '../economy/league';
import type { ArcherId } from '../economy/data';
import { profile } from '../state/save';
import { buildShell, NAV_H } from '../ui/shell';
import { pinToEdge } from '../ui/view';
import { bodyText, CSS, gameLabel, INSET, PANEL, plainLabel } from '../ui/theme';
import { addPanel, loadPhoto, profileTileTexture } from '../ui/paint';
import { makeButton, restartWithToast, tabStrip, toast } from '../ui/widgets';

/** GOALS: the weekly world leaderboard and achievements (docs/ECONOMY.md §9.4). Challenges live on HOME. */
export class GoalsScene extends Phaser.Scene {
  constructor() {
    super('Goals');
  }

  create(data?: { tab?: number }) {
    economy.ensureDaily();
    buildShell(this, 'Goals');
    const tab = data?.tab ?? 0;
    // Header-row title: moves up with the header on screens narrower than 16:9.
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'GOALS', gameLabel(80, CSS.goldTitle)).setOrigin(0.5));
    tabStrip(this, 150, 200, ['LEADERBOARD', 'ACHIEVEMENTS'], tab, (i) => this.scene.restart({ tab: i }));
    if (tab === 0) this.leaderboard();
    else this.achievements();
  }

  // ── weekly world leaderboard: coins from verified online wins (economy/league.ts) ──
  private leaderboard() {
    this.add.text(GAME_W / 2 + 700, 202, `Resets in ${untilWeekEnd()}`, bodyText(22, CSS.secondary, 800)).setOrigin(1, 0.5);
    this.add.text(GAME_W / 2, 262, 'Coins won online this week · whole world', bodyText(22, CSS.tertiary, 800)).setOrigin(0.5);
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

  private drawBoard(board: Leaderboard) {
    const myUid = account.state.uid;
    const rowH = 52;
    const gap = 4;
    const perCol = LEADERBOARD_SIZE / 2;
    const top = 300;
    // Up to 10 rows: one centred column; more: two columns side by side.
    const twoCols = board.top.length > perCol;
    const colW = 690;
    // Ties share a rank (1 + players with more coins).
    let rank = 0;
    board.top.forEach((r, i) => {
      if (i === 0 || r.coins !== board.top[i - 1]!.coins) rank = i + 1;
      const x = twoCols ? GAME_W / 2 - 355 + Math.floor(i / perCol) * 710 : GAME_W / 2;
      const y = top + (i % perCol) * (rowH + gap) + rowH / 2;
      this.boardRow(x, y, colW, rowH, rank, r, r.uid === myUid);
    });
    // My own row, pinned under the board — only when I'm not already in the top 20 (or a nudge
    // when I have no row yet). Kept clear of the nav bar (GAME_H is the shortest the screen gets).
    const pinH = rowH + 10;
    const y = Math.min(top + perCol * (rowH + gap) + 18 + pinH / 2, GAME_H - NAV_H - 16 - pinH / 2);
    const onBoard = board.top.some((r) => r.uid === myUid);
    if (board.me && !onBoard) this.boardRow(GAME_W / 2, y, twoCols ? 1400 : colW, pinH, board.me.rank, { ...board.me, name: `${board.me.name} (you)` }, true);
    else if (!board.me && board.top.length) this.add.text(GAME_W / 2, y, 'Win an online match to get on this week’s board', bodyText(24, CSS.secondary, 800)).setOrigin(0.5);
  }

  private boardRow(x: number, y: number, w: number, h: number, rank: number, r: LeaderRow, mine: boolean) {
    const medal = ['#ffd933', '#d8e2f0', '#e0975a'][rank - 1];
    addPanel(this, x, y, w, h, mine ? { ...PANEL, radius: 16, border: 4, borderColor: '#ffd933' } : { ...INSET, radius: 16 });
    const l = x - w / 2;
    this.add.text(l + 44, y, String(rank), gameLabel(rank > 99 ? 22 : 28, medal ?? CSS.white)).setOrigin(0.5);
    // My row follows my profile tile (live Google photo / current archer); others show what the
    // server stored at their latest win.
    this.rowAvatar(l + 112, y, h - 10, mine ? profile.character : r.archer, mine ? account.state.photoURL : (r.photo ?? null));
    this.add.text(l + 154, y, r.name, plainLabel(24, CSS.white)).setOrigin(0, 0.5).setCrop(0, 0, w - 380, 60);
    this.add.text(x + w / 2 - 150, y, `Lv ${r.level}`, bodyText(20, CSS.tertiary, 800)).setOrigin(1, 0.5);
    this.add.text(x + w / 2 - 24, y, `${(r.coins ?? 0).toLocaleString('en-US')} coins`, gameLabel(26, CSS.gold)).setOrigin(1, 0.5);
  }

  /** Same tile as the header: the Google photo when there is one (swapped in once loaded), else the archer. */
  private rowAvatar(x: number, y: number, size: number, archer: ArcherId, url: string | null) {
    const img = this.add.image(x, y, profileTileTexture(this, size, archer, null));
    img.setOrigin(0.5, size / 2 / img.height);
    if (!url) return;
    void loadPhoto(url).then((photo) => {
      if (photo && img.scene) img.setTexture(profileTileTexture(this, size, archer, { url, img: photo }));
    });
  }

  private achievements() {
    const linked = account.state.status === 'google';
    ACHIEVEMENTS.forEach((a, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const w = 560;
      const h = 100;
      const x = GAME_W / 2 - 590 + col * 590;
      const y = 300 + row * 110;
      const v = economy.achievementValue(a, linked);
      const done = v >= a.target;
      const claimed = profile.eco.claimedAchievements.includes(a.id);
      addPanel(this, x, y, w, h, claimed ? INSET : { ...PANEL, radius: 20, border: done ? 4 : 3, borderColor: done ? '#5bd980' : 'rgba(255,255,255,0.6)' });
      this.add.image(x - w / 2 + 46, y, a.gems ? 'gem' : 'star').fitSize(52).setAlpha(claimed ? 0.5 : 1);
      this.add.text(x - w / 2 + 84, y - 20, a.text, plainLabel(22, claimed ? CSS.tertiary : CSS.white)).setOrigin(0, 0.5);
      const reward = a.gems ? `${a.gems} gems` : `${a.cards} cards`;
      this.add.text(x - w / 2 + 84, y + 18, claimed ? 'Claimed' : `${Math.min(v, a.target)} / ${a.target}  ·  ${reward}`, bodyText(18, CSS.secondary, 800)).setOrigin(0, 0.5);
      if (done && !claimed) {
        makeButton(this, x + w / 2 - 80, y, 130, 60, 'CLAIM', () => {
          const r = economy.claimAchievement(a.id, linked);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.coins();
          restartWithToast(this, `+${r.gems ? `${r.gems} gems` : `${r.cards} cards`}`, CSS.gold);
        }, { skin: 'lime', size: 22 });
      }
    });
  }
}
