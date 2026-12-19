import Phaser from 'phaser';
import { account } from '../account/account';
import { Sfx } from '../audio/sfx';
import { SOCIAL } from '../economy/social';
import { LiveInvite, social } from '../social';
import { nowMs, profile } from '../state/save';
import { bodyText, CSS, gameLabel } from './theme';
import { makeButton, makeModal, toast } from './widgets';

/** Screens where an incoming challenge is declined at once (ECONOMY.md §10, spec §3). */
const BUSY = new Set(['Boot', 'Game', 'Matchmaking', 'Result']);

const countdown = (scene: Phaser.Scene, expiresAt: number, text: Phaser.GameObjects.Text, onExpired: () => void) => {
  const tick = () => {
    const left = Math.ceil((expiresAt - nowMs()) / 1000);
    text.setText(`${Math.max(0, left)} s`);
    if (left <= 0) onExpired();
  };
  tick();
  return scene.time.addEvent({ delay: 250, loop: true, callback: tick });
};

/** CHALLENGE on a friend: send the invite, wait for the answer, then open the private room. */
export function challengeFriend(scene: Phaser.Scene, uid: string, name: string) {
  void social.invite(uid).then((r) => {
    if (!scene.sys.isActive()) return;
    if (!r.ok) return toast(scene, r.reason, CSS.danger);
    let done = false;
    let off: () => void = () => {};
    let ev: Phaser.Time.TimerEvent | null = null;
    const m = makeModal(scene, 760, 460, 'CHALLENGE', () => {
      if (done) return;
      done = true;
      ev?.remove();
      off();
      void social.cancelInvite(r.id);
    });
    const finish = (msg: string | null, room?: string) => {
      if (done) return;
      done = true;
      ev?.remove();
      off();
      m.close();
      if (room) scene.scene.start('Matchmaking', { privateRoom: room, friendUid: uid });
      else if (msg) toast(scene, msg, CSS.danger);
    };
    m.content.add(scene.add.text(0, -50, `Waiting for ${name}…`, gameLabel(40)).setOrigin(0.5));
    const timer = scene.add.text(0, 20, '', bodyText(26, CSS.secondary, 800)).setOrigin(0.5);
    m.content.add(timer);
    m.content.add(makeButton(scene, 0, 130, 300, 90, 'CANCEL', () => m.close(), { skin: 'primary', size: 32 }));
    ev = countdown(scene, nowMs() + SOCIAL.inviteMs, timer, () => finish(`${name} didn't answer`));
    off = account.watchInvite(r.id, (inv) => {
      if (inv?.status === 'accepted') finish(null, inv.room);
      else if (inv?.status === 'declined') finish(`${name} can't play right now`);
    });
  });
}

/** Incoming challenges pop up on whatever menu screen is showing. Call once at boot. */
export function installInvitePopup(game: Phaser.Game) {
  social.onInvite((inv) => {
    const scene = game.scene.getScenes(true).find((s) => s.sys.settings.key !== 'Boot');
    if (!scene || BUSY.has(scene.sys.settings.key)) {
      void social.respondInvite(inv.id, false);
      return;
    }
    showInvite(scene, inv);
  });
  social.onNewFriend((uid) => {
    const scene = game.scene.getScenes(true).find((s) => s.sys.settings.key !== 'Boot');
    if (!scene || BUSY.has(scene.sys.settings.key)) return;
    const name = profile.recentOpponents?.find((o) => o.uid === uid)?.name || social.presence[uid]?.name || 'A player';
    toast(scene, `${name} accepted your request`, CSS.gold);
  });
}

function showInvite(scene: Phaser.Scene, inv: LiveInvite) {
  Sfx.point();
  let answered = false;
  let ev: Phaser.Time.TimerEvent | null = null;
  const m = makeModal(scene, 860, 500, 'CHALLENGE!', () => {
    ev?.remove();
    if (answered) return;
    answered = true;
    void social.respondInvite(inv.id, false);
  }, 300);
  const c = m.content;
  c.add(scene.add.text(0, -70, `${inv.fromName} challenges you`, gameLabel(42)).setOrigin(0.5));
  c.add(scene.add.text(0, -20, 'Friendly duel · XP only', bodyText(24, CSS.secondary, 800)).setOrigin(0.5));
  const timer = scene.add.text(0, 30, '', bodyText(24, CSS.secondary, 800)).setOrigin(0.5);
  c.add(timer);
  ev = countdown(scene, inv.expiresAt, timer, () => {
    answered = true;
    m.close();
  });
  c.add(
    makeButton(scene, -170, 140, 300, 96, 'ACCEPT', () => {
      if (answered) return;
      answered = true;
      m.close();
      void social.respondInvite(inv.id, true).then((r) => {
        const live = scene.game.scene.getScenes(true).find((s) => s.sys.settings.key !== 'Boot') ?? scene;
        if (r.ok && r.room) live.scene.start('Matchmaking', { privateRoom: r.room, friendUid: inv.from });
        else toast(live, r.ok ? 'Challenge expired' : r.reason, CSS.danger);
      });
    }, { skin: 'lime', size: 32 }),
  );
  c.add(makeButton(scene, 170, 140, 300, 96, 'DECLINE', () => m.close(), { skin: 'primary', size: 32 }));
}
