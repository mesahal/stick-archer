import Phaser from 'phaser';
import { CHARACTERS, CharacterId, ECONOMY } from '../config';
import { account, AccountState } from '../account/account';
import { applyVolumes, Sfx } from '../audio/sfx';
import {
  canClaim,
  ChestKind,
  chestRemainingMs,
  claimChest,
  commitProfile,
  commitSettings,
  formatCountdown,
  profile,
  resetProgress,
  settings,
} from '../state/save';
import { bodyText, COLORS, CSS, gameLabel, plainLabel } from './theme';
import { Button, makeButton, makeModal, makeSlider, makeToggle, toast } from './widgets';

// ── Settings — layout follows designs/specs/03_settings_modal.md (one 620-wide column) ──────
export function openSettings(scene: Phaser.Scene, onClosed?: () => void) {
  const W = 800;
  const H = 900;
  const m = makeModal(scene, W, H, 'SETTINGS', onClosed);
  const c = m.content;
  const L = -310;
  const R = 310;
  let y = m.headerY + 68;

  const section = (title: string) => {
    c.add(scene.add.text(L, y, title, gameLabel(28, CSS.gold)).setOrigin(0, 0.5));
    c.add(scene.add.rectangle(0, y + 24, R - L, 2, 0xffffff, 0.14));
    y += 58;
  };
  // Return the Text, not c.add()'s result — that is the whole modal, and Mute All greyed and
  // disabled every control through it.
  const rowLabel = (text: string, yy: number) => {
    const t = scene.add.text(L, yy, text, plainLabel(28)).setOrigin(0, 0.5);
    c.add(t);
    return t;
  };

  section('CHARACTER');
  const chips: Record<CharacterId, { bg: Phaser.GameObjects.Graphics; label: Phaser.GameObjects.Text }> = {} as never;
  const chipY = y + 4;
  const drawChips = () => {
    (Object.keys(CHARACTERS) as CharacterId[]).forEach((id, i) => {
      const chip = chips[id];
      const selected = profile.character === id;
      const x = i === 0 ? -155 : 155;
      chip.bg.clear();
      if (selected) {
        chip.bg.fillStyle(COLORS.goldDark, 1).fillRoundedRect(x - 150, chipY - 32 + 4, 300, 64, 32);
        chip.bg.fillStyle(COLORS.gold, 1).fillRoundedRect(x - 150, chipY - 32, 300, 64, 32);
      } else {
        chip.bg.fillStyle(COLORS.slate, 1).fillRoundedRect(x - 150, chipY - 32, 300, 64, 32);
      }
      chip.label.setStyle(selected ? gameLabel(30) : plainLabel(30, CSS.secondary));
    });
  };
  (Object.keys(CHARACTERS) as CharacterId[]).forEach((id, i) => {
    const x = i === 0 ? -155 : 155;
    const bg = scene.add.graphics();
    const label = scene.add.text(x, chipY - 2, CHARACTERS[id].name, plainLabel(30)).setOrigin(0.5);
    const hit = scene.add.rectangle(x, chipY, 300, 64, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => {
      profile.character = id;
      commitProfile();
      Sfx.click();
      drawChips();
    });
    chips[id] = { bg, label };
    c.add([bg, label, hit]);
  });
  drawChips();
  y += 72 + 12;

  section('AUDIO');
  const volumeRows: Phaser.GameObjects.GameObject[] = [];
  const volumeRow = (label: string, get: () => number, set: (v: number) => void) => {
    const l = rowLabel(label, y);
    const val = scene.add.text(R, y, `${Math.round(get() * 100)}%`, plainLabel(28, CSS.secondary)).setOrigin(1, 0.5);
    c.add(val);
    const s = makeSlider(scene, 0, y + 40, R - L, get(), (v) => {
      set(v);
      val.setText(`${Math.round(v * 100)}%`);
      applyVolumes();
      commitSettings();
    });
    c.add(s);
    volumeRows.push(l, val, s);
    y += 88;
  };
  volumeRow('Sound FX', () => settings.sfx, (v) => (settings.sfx = v));
  volumeRow('Music', () => settings.music, (v) => (settings.music = v));

  // Mute All greys out and locks the volume rows so "100%" doesn't contradict it.
  const setVolumeRowsEnabled = (on: boolean) =>
    volumeRows.forEach((o) => {
      (o as unknown as Phaser.GameObjects.Components.Alpha).setAlpha(on ? 1 : 0.4);
      if (o instanceof Phaser.GameObjects.Container)
        o.list.forEach((ch) => {
          if (ch.input) ch.input.enabled = on;
        });
    });

  const toggleRow = (label: string, get: () => boolean, set: (v: boolean) => void) => {
    rowLabel(label, y);
    c.add(makeToggle(scene, R - 48, y, get(), (v) => {
      set(v);
      commitSettings();
    }));
    y += 56;
  };
  toggleRow('Vibration', () => settings.vibration, (v) => (settings.vibration = v));
  toggleRow('Mute All', () => settings.muted, (v) => {
    settings.muted = v;
    applyVolumes();
    setVolumeRowsEnabled(!v);
  });
  setVolumeRowsEnabled(!settings.muted);
  y += 14;

  section('CONTROLS');
  toggleRow('Aim Assist (trajectory preview)', () => settings.aimAssist, (v) => (settings.aimAssist = v));

  const reset = scene.add.text(0, H / 2 - 72 - 26, 'RESET PROGRESS', plainLabel(26, CSS.danger)).setOrigin(0.5);
  const underline = scene.add.rectangle(0, reset.y + 18, reset.width - 8, 2, 0xff7070);
  reset.setInteractive({ useHandCursor: true }).on('pointerup', () => {
    Sfx.click();
    confirm(scene, 'RESET PROGRESS?', 'This erases your coins, gems, level and stats.\nThis cannot be undone.', 'RESET', () => {
      resetProgress();
      toast(scene, 'Progress reset');
    });
  });
  c.add([reset, underline]);
  return m;
}

export function confirm(scene: Phaser.Scene, title: string, body: string, okLabel: string, onOk: () => void, onClosed?: () => void) {
  const m = makeModal(scene, 760, 460, title, onClosed, 200);
  m.content.add(scene.add.text(0, -30, body, { ...bodyText(26, CSS.secondary), align: 'center' }).setOrigin(0.5));
  // Cancel is the safe default: neutral blue; the destructive action is red.
  m.content.add(makeButton(scene, -150, 120, 260, 84, 'CANCEL', () => m.close(), { skin: 'primary', size: 34 }));
  m.content.add(makeButton(scene, 150, 120, 260, 84, okLabel, () => { m.close(); onOk(); }, { skin: 'danger', size: 34 }));
  return m;
}

// ── Daily Rewards — designs/specs/12_login_rewards.md ────────────────────────────────────
export function openDailyRewards(scene: Phaser.Scene, onClosed?: () => void) {
  const W = 800;
  const H = 640;
  const m = makeModal(scene, W, H, 'DAILY REWARDS', onClosed);
  const c = m.content;
  c.add(scene.add.text(0, m.headerY + 46, 'Claim free coins and gems', bodyText(24, 'rgba(255,255,255,0.8)')).setOrigin(0.5));

  const refreshers: (() => void)[] = [];
  const card = (kind: ChestKind, x: number) => {
    const y = 60; // card centre (spec 12: −60 in Unity's y-up space)
    const accent = kind === 'hourly' ? COLORS.gold : COLORS.gem;
    const g = scene.add.graphics();
    g.fillStyle(0x000000, 0.3).fillRoundedRect(x - 150, y - 180 + 8, 300, 360, 24);
    g.fillStyle(accent, 0.55).fillRoundedRect(x - 150, y - 180, 300, 360, 24);
    g.fillStyle(COLORS.cardInner, 1).fillRoundedRect(x - 146, y - 176, 292, 352, 22);
    g.fillStyle(accent, 1).fillRoundedRect(x - 124, y - 161, 248, 42, 21);
    c.add(g);
    c.add(scene.add.text(x, y - 142, kind === 'hourly' ? 'HOURLY' : '12 HOUR', gameLabel(26)).setOrigin(0.5));
    const chest = scene.add.image(x, y - 40, kind === 'hourly' ? 'chest_hourly' : 'chest_mega').setDisplaySize(130, 112);
    c.add(chest);
    scene.tweens.add({ targets: chest, y: chest.y - 6, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    // reward row
    const row = scene.add.container(x, y + 40);
    const items: Phaser.GameObjects.GameObject[] = [];
    const add = (icon: string, amount: number) => {
      items.push(scene.add.image(0, 0, icon).setDisplaySize(40, 40));
      items.push(scene.add.text(0, -2, `+${amount}`, gameLabel(34)).setOrigin(0, 0.5));
    };
    add('coin', kind === 'hourly' ? ECONOMY.hourlyCoins : ECONOMY.twelveCoins);
    if (kind === 'twelve') add('gem', ECONOMY.twelveGems);
    let px = 0;
    items.forEach((o, i) => {
      const isIcon = o instanceof Phaser.GameObjects.Image;
      if (isIcon && i > 0) px += 20;
      if (isIcon) {
        (o as Phaser.GameObjects.Image).setX(px + 20);
        px += 48;
      } else {
        (o as Phaser.GameObjects.Text).setX(px);
        px += (o as Phaser.GameObjects.Text).width;
      }
    });
    items.forEach((o) => ((o as Phaser.GameObjects.Image).x -= px / 2));
    row.add(items);
    c.add(row);

    const timer = scene.add.text(x, y + 158, '', bodyText(16, 'rgba(255,255,255,0.55)')).setOrigin(0.5);
    c.add(timer);
    const btn: Button = makeButton(scene, x, y + 106, 248, 70, 'CLAIM', () => {
      if (!claimChest(kind)) return;
      Sfx.coins();
      Sfx.vibrate(40);
      const burst = scene.add.image(x, y - 40, 'sparkle').setDisplaySize(60, 60);
      c.add(burst);
      scene.tweens.add({ targets: burst, scale: 3, alpha: 0, duration: 500, onComplete: () => burst.destroy() });
      toast(scene, kind === 'hourly' ? `+${ECONOMY.hourlyCoins} coins` : `+${ECONOMY.twelveCoins} coins  +${ECONOMY.twelveGems} gems`, CSS.gold);
      refresh();
    }, { skin: 'lime', size: 36 });
    c.add(btn);
    const refresh = () => {
      const ok = canClaim(kind);
      btn.setEnabled(ok);
      timer.setText(ok ? '' : `Available in ${formatCountdown(chestRemainingMs(kind))}`);
    };
    refresh();
    refreshers.push(refresh);
  };
  card('hourly', -170);
  card('twelve', 170);

  const ev = scene.time.addEvent({ delay: 1000, loop: true, callback: () => refreshers.forEach((r) => r()) });
  m.root.once(Phaser.GameObjects.Events.DESTROY, () => ev.remove());
  return m;
}

// ── Account — docs/ONLINE_AND_ACCOUNTS.md §1 ─────────────────────────────────────────────
export function openAccount(scene: Phaser.Scene) {
  const W = 800;
  const H = 720;
  const m = makeModal(scene, W, H, 'ACCOUNT');
  const c = m.content;
  const top = m.headerY + 90;

  c.add(scene.add.circle(-250, top + 40, 66, COLORS.gold));
  c.add(scene.add.image(-250, top + 40, CHARACTERS[profile.character].avatar).setDisplaySize(118, 118));
  const name = scene.add.text(-150, top + 10, profile.displayName, gameLabel(40)).setOrigin(0, 0.5);
  const stats = scene.add.text(-150, top + 62, `LV ${profile.level}   ·   ${profile.wins} wins   ·   ${profile.losses} losses`, bodyText(22, CSS.secondary, 800)).setOrigin(0, 0.5);
  c.add([name, stats]);

  const statusText = scene.add.text(0, top + 170, '', { ...bodyText(24, CSS.white, 700), align: 'center', wordWrap: { width: 620 } }).setOrigin(0.5);
  c.add(statusText);
  const buttons = scene.add.container(0, 0);
  c.add(buttons);

  const render = (s: AccountState) => {
    name.setText(profile.displayName);
    stats.setText(`LV ${profile.level}   ·   ${profile.wins} wins   ·   ${profile.losses} losses`);
    buttons.removeAll(true);
    let text = '';
    switch (s.status) {
      case 'disabled':
        text = 'Cloud save is not set up in this build.\nYour progress is saved on this device.';
        break;
      case 'starting':
        text = 'Connecting to your account…';
        break;
      case 'error':
        text = "Couldn't reach the account service.\nYou can keep playing — progress is saved on this device.";
        break;
      case 'guest':
        text = 'Playing as a guest. Sign in with Google to keep your progress\nif you lose this device or play on another one.';
        buttons.add(makeButton(scene, 0, top + 300, 520, 96, 'SIGN IN WITH GOOGLE', () => void link(), { skin: 'lime', size: 32, icon: 'globe' }));
        break;
      case 'google':
        text = `Signed in with Google${s.email ? `\n${s.email}` : ''}`;
        buttons.add(makeButton(scene, 0, top + 300, 360, 90, 'SIGN OUT', () =>
          confirm(scene, 'SIGN OUT?', 'Your progress stays in your Google account.\nThis device starts over as a new guest.', 'SIGN OUT', () => void account.signOut()),
        { skin: 'primary', size: 32, icon: 'exit' }));
        break;
    }
    if (s.status === 'guest' || s.status === 'google') {
      const sync = s.syncing ? 'Saving…' : s.pending ? 'Waiting to save (offline?)' : s.lastSync ? 'All progress saved to the cloud' : '';
      if (sync) text += `\n\n${sync}`;
      const del = scene.add.text(0, H / 2 - 72 - 26, 'Delete account', plainLabel(24, CSS.danger)).setOrigin(0.5);
      del.setInteractive({ useHandCursor: true }).on('pointerup', () =>
        confirm(scene, 'DELETE ACCOUNT?', 'This permanently deletes your progress, coins, gems\nand sign-in. This cannot be undone.', 'DELETE', () =>
          void account.deleteAccount().then(() => toast(scene, 'Account deleted')).catch(() => toast(scene, "Couldn't delete — try again", CSS.danger)),
        ),
      );
      buttons.add([del, scene.add.rectangle(0, del.y + 17, del.width - 6, 2, 0xff7070)]);
    }
    statusText.setText(text);
  };

  const link = async () => {
    const r = await account.linkGoogle();
    if (r.kind === 'linked') toast(scene, 'Signed in — progress saved', CSS.gold);
    else if (r.kind === 'error') toast(scene, "Couldn't sign in", CSS.danger);
    else if (r.kind === 'conflict') {
      // A1: that Google account already has progress somewhere else.
      const q = makeModal(scene, 860, 520, 'ALREADY USED', undefined, 200);
      q.content.add(
        scene.add
          .text(0, -50, 'This Google account already has saved progress.\nWhich progress do you want to keep?', { ...bodyText(26, CSS.secondary), align: 'center' })
          .setOrigin(0.5),
      );
      q.content.add(makeButton(scene, -200, 120, 360, 90, "ACCOUNT'S", () => {
        q.close();
        void account.resolveConflict(r.pending, 'account');
      }, { skin: 'lime', size: 30 }));
      q.content.add(makeButton(scene, 200, 120, 360, 90, "THIS DEVICE'S", () =>
        confirm(scene, 'OVERWRITE?', "The Google account's saved progress will be\nreplaced by this device's. This cannot be undone.", 'OVERWRITE', () => {
          q.close();
          void account.resolveConflict(r.pending, 'device');
        }),
      { skin: 'danger', size: 30 }));
    }
  };

  const off = account.on(render);
  m.root.once(Phaser.GameObjects.Events.DESTROY, () => off());
  return m;
}
