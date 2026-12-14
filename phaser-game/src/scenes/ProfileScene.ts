import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { economy } from '../economy';
import { ACHIEVEMENTS, ARCHERS, archerOrUnknown, ARROWS, BOWS, isArcherId, isArrowId, isBowId } from '../economy/data';
import type { PlayerProfile } from '../economy/profile';
import { social } from '../social';
import { challengeFriend } from '../ui/invite';
import { bodyText, CSS, gameLabel } from '../ui/theme';
import { coverBackground, pinToEdge, screenEdges } from '../ui/view';
import { backButton, makeButton, toast } from '../ui/widgets';
import { goTo } from '../ui/shell';

export interface ProfileSceneData {
  uid: string;
  /** The screen to return to, with the data it was opened with. */
  back: { key: string; data?: object };
}

const ago = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

/**
 * Another player's profile. Humans and server-played accounts arrive through the same `profile`
 * action and are drawn by the same code: nothing here can tell them apart.
 */
export class ProfileScene extends Phaser.Scene {
  constructor() {
    super('Profile');
  }

  create(data: ProfileSceneData) {
    coverBackground(this, this.add.image(GAME_W / 2, GAME_H / 2, 'bg_defeat'));
    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W * 2, GAME_H * 2, 0x0a1430, 0.72);
    this.cameras.main.fadeIn(200, 10, 14, 28);
    const edge = screenEdges(this);
    const back = backButton(this, edge.left + 80, GAME_H - 80, () => goTo(this, data.back.key, data.back.data)).setDepth(40);
    pinToEdge(this, 'left', back);
    pinToEdge(this, 'bottom', back);
    const status = this.add.text(GAME_W / 2, GAME_H / 2, 'Loading…', bodyText(34, CSS.white, 700)).setOrigin(0.5);
    void economy.profile(data.uid).then((p) => {
      if (!this.scene.isActive()) return;
      if (!p) return void status.setText('Player not found');
      status.destroy();
      this.draw(p);
    });
  }

  private draw(p: PlayerProfile) {
    const L = 140;
    this.add.image(L + 100, 250, ARCHERS[archerOrUnknown(p.character)].avatar).setDisplaySize(200, 200);
    this.add.text(L + 240, 170, p.name, gameLabel(60, CSS.goldTitle));
    this.add.text(L + 240, 245, `${p.country}   LV ${p.level}   POWER ${p.power}`, bodyText(32, CSS.white, 700));
    const online = p.presence.state !== 'offline';
    this.add.text(L + 240, 292, online ? 'Online' : `Last seen ${ago(Date.now() - p.presence.lastSeen)}`, bodyText(28, online ? CSS.success : CSS.tertiary, 700));

    const total = p.wins + p.losses;
    const rate = total ? Math.round((p.wins / total) * 100) : 0;
    this.add.text(L, 400, `Wins ${p.wins}    Losses ${p.losses}    Win rate ${rate}%${p.weekRank ? `    Week rank #${p.weekRank}` : ''}`, bodyText(32, CSS.white, 700));
    this.add.text(L, 448, `Member since ${new Date(p.joinedAt).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}`, bodyText(26, CSS.tertiary, 700));

    this.add.text(L, 520, 'RECENT MATCHES', gameLabel(34, CSS.goldTitle));
    if (!p.recent.length) this.add.text(L, 575, 'No matches yet', bodyText(26, CSS.tertiary, 700));
    p.recent.slice(0, 10).forEach((m, i) => {
      this.add.text(L, 572 + i * 38, `${m.won ? 'W' : 'L'}   ${m.scores[0]}–${m.scores[1]}   vs ${m.opponent}   ${ago(Date.now() - m.at)}`, bodyText(26, m.won ? CSS.success : CSS.danger, 700));
    });

    const x2 = GAME_W / 2 + 120;
    this.add.text(x2, 520, 'COLLECTION', gameLabel(34, CSS.goldTitle));
    // Ids this build does not know (a newer roster) are skipped. With 20 archers only the eight best are listed, so the page never runs off the bottom.
    const known = p.collection.archers.filter((a) => isArcherId(a.id)).sort((a, b) => b.level - a.level);
    const shown = known.slice(0, 8);
    const more = known.length - shown.length;
    this.add.text(x2, 572, [...shown.map((a) => `${ARCHERS[a.id].name}  LV ${a.level}`), ...(more > 0 ? [`+${more} more`] : [])].join('\n'), bodyText(26, CSS.white, 700));
    const gear = [
      ...p.collection.bows.filter((b) => b !== 'training' && isBowId(b)).map((b) => BOWS[b].name),
      ...p.collection.arrows.filter((a) => a !== 'wooden' && isArrowId(a)).map((a) => ARROWS[a].name),
    ];
    this.add.text(x2 + 420, 572, gear.length ? gear.join('\n') : 'Starter gear', bodyText(24, CSS.secondary, 700));
    const names = p.collection.achievements.map((id) => ACHIEVEMENTS.find((a) => a.id === id)?.text).filter((t): t is string => !!t);
    this.add.text(x2, 572 + Math.max(shown.length + (more > 0 ? 1 : 0), 1) * 36 + 24, `${names.length} achievements`, bodyText(26, CSS.tertiary, 700));

    const bx = GAME_W - 380;
    if (social.view?.friends?.[p.uid]) {
      makeButton(this, bx, 300, 300, 100, 'CHALLENGE', () => challengeFriend(this, p.uid, p.name), { skin: 'lime', size: 36 });
    } else {
      const sent = !!social.view?.requestsOut?.[p.uid];
      const btn = makeButton(this, bx, 300, 320, 100, sent ? 'REQUEST SENT' : 'ADD FRIEND', async () => {
        const r = await social.request({ uid: p.uid });
        toast(this, r.ok ? (r.friends ? 'You are friends now' : 'Request sent') : r.reason, r.ok ? CSS.gold : CSS.danger);
      }, { skin: 'primary', size: 32 });
      if (sent) btn.setAlpha(0.6);
    }
  }
}
