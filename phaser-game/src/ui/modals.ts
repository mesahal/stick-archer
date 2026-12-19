import Phaser from 'phaser';
import { ECONOMY, GAME_W } from '../config';
import { account, AccountState } from '../account/account';
import { applyVolumes, Sfx } from '../audio/sfx';
import { economy } from '../economy';
import {
  canClaim,
  commitProfile,
  chestRemainingMs,
  commitSettings,
  formatCountdown,
  formatNumber,
  profile,
  resetProgress,
  settings,
  xpToAdvance,
} from '../state/save';
import { countriesByName, flagEmoji } from '../state/country';
import { bodyText, COLORS, CSS, gameLabel, plainLabel } from './theme';
import { makeScrollList } from './scrollList';
import { screenEdges } from './view';
import { watchAd } from './watchAd';
import { coinStackTexture } from './paint';
import { chestImage } from './chests';
import { playChestReveal } from './chestReveal';
import { LINKS, openExternal } from '../native/links';
import { Button, listRow, makeButton, makeModal, makeSheet, makeSlider, makeToggle, profileTile, progressPill, toast } from './widgets';

// ── Settings — full-screen page, Cricket League-style rows (label left, control right) ────────
export function openSettings(scene: Phaser.Scene, onClosed?: () => void) {
  const m = makeSheet(scene, 'SETTINGS', onClosed);
  // One wide column that scrolls, so every option can be reached on any screen height.
  const COL_W = 1100;
  const cx = GAME_W / 2;
  const top = m.headerY + 90;
  const list = makeScrollList(scene, cx - COL_W / 2, top, COL_W, screenEdges(scene).bottom - 30 - top);
  m.content.add(list.root);
  const c = list.content;
  let y = top + 40;
  const column = () => ({
    section(title: string) {
      c.add(scene.add.text(cx - COL_W / 2 + 6, y, title, gameLabel(34)).setOrigin(0, 0.5));
      y += 58;
    },
    row(label: string) {
      const r = listRow(scene, cx, y, COL_W, label);
      c.add(r);
      y += 84;
      return r;
    },
  });
  /** x of a control's centre at the right end of a row, given its width. */
  const right = (w: number) => COL_W / 2 - 24 - w / 2;
  const valueText = (row: Phaser.GameObjects.Container, text: string, color: string = CSS.secondary) => {
    const t = scene.add.text(COL_W / 2 - 24, 0, text, plainLabel(24, color)).setOrigin(1, 0.5);
    row.add(t);
    return t;
  };
  const toggle = (row: Phaser.GameObjects.Container, get: () => boolean, set: (v: boolean) => void) =>
    row.add(makeToggle(scene, right(96), 0, get(), (v) => {
      set(v);
      commitSettings();
    }));

  // ── account, controls, sound
  const L = column();
  L.section('Account');
  const googleRow = L.row('Google');
  const saveRow = L.row('Cloud save');
  const googleCtl = scene.add.container(0, 0);
  const saveCtl = scene.add.container(0, 0);
  googleRow.add(googleCtl);
  saveRow.add(saveCtl);

  L.section('Controls');
  toggle(L.row('Aim assist (trajectory preview)'), () => settings.aimAssist, (v) => (settings.aimAssist = v));
  toggle(L.row('Wind cues (flag and leaves)'), () => settings.windCues, (v) => (settings.windCues = v));
  toggle(L.row('Duck (test, practice only)'), () => settings.duckPrototype, (v) => (settings.duckPrototype = v));

  L.section('Sound');
  const volumeRows: Phaser.GameObjects.Container[] = [];
  const volumeRow = (label: string, get: () => number, set: (v: number) => void) => {
    const row = L.row(label);
    const val = valueText(row, `${Math.round(get() * 100)}%`);
    const s = makeSlider(scene, right(300) - 90, 0, 300, get(), (v) => {
      set(v);
      val.setText(`${Math.round(v * 100)}%`);
      applyVolumes();
      commitSettings();
    });
    row.add(s);
    volumeRows.push(row);
  };
  volumeRow('Sound effects', () => settings.sfx, (v) => (settings.sfx = v));
  // Mute All greys out and locks the volume rows so "100%" doesn't contradict it.
  const setVolumeRowsEnabled = (on: boolean) =>
    volumeRows.forEach((row) => {
      row.setAlpha(on ? 1 : 0.45);
      row.list.forEach((ch, i) => {
        // Controls sit in the row directly (toggles) or one container down (sliders); i 0 is the row panel.
        if (i > 0 && ch.input) ch.input.enabled = on;
        if (ch instanceof Phaser.GameObjects.Container) ch.list.forEach((g) => g.input && (g.input.enabled = on));
      });
    });
  // Mute all silences vibration too (Sfx.vibrate), so its row greys out with the volumes (QA B7).
  const vibrationRow = L.row('Vibration');
  toggle(vibrationRow, () => settings.vibration, (v) => (settings.vibration = v));
  volumeRows.push(vibrationRow);
  toggle(L.row('Mute all'), () => settings.muted, (v) => {
    settings.muted = v;
    applyVolumes();
    setVolumeRowsEnabled(!v);
  });
  setVolumeRowsEnabled(!settings.muted);

  // ── info, progress, help
  const R = column();
  R.section('Info');
  const idRow = R.row('Player ID');
  const idText = valueText(idRow, '', CSS.white);
  idRow.list[0].setInteractive(new Phaser.Geom.Rectangle(-COL_W / 2, -36, COL_W, 72), Phaser.Geom.Rectangle.Contains).on('pointerup', () => {
    const id = account.playerId();
    void navigator.clipboard?.writeText(id).then(() => toast(scene, 'Player ID copied'), () => toast(scene, id));
  });
  valueText(R.row('Version'), __APP_VERSION__);
  const nameText = valueText(R.row('Name'), profile.displayName, CSS.white);

  R.section('Progress');
  const resetRow = R.row('Reset progress on this device');
  const resetCtl = scene.add.container(0, 0);
  resetRow.add(resetCtl);
  const deleteRow = R.row('Delete account');
  const deleteCtl = scene.add.container(0, 0);
  deleteRow.add(deleteCtl);

  // Play requires the privacy policy to be reachable in the app; pages live in the repo's site/.
  R.section('Help & legal');
  const legal = R.row('Privacy & terms');
  legal.add(makeButton(scene, right(200) - 216, 0, 200, 60, 'PRIVACY', () => openExternal(LINKS.privacy), { skin: 'primary', size: 24 }));
  legal.add(makeButton(scene, right(200), 0, 200, 60, 'TERMS', () => openExternal(LINKS.terms), { skin: 'primary', size: 24 }));
  R.row('Support').add(makeButton(scene, right(200), 0, 200, 60, 'CONTACT', () => openExternal(LINKS.support), { skin: 'primary', size: 24 }));

  list.setContentHeight(y - top + 20);

  const render = (s: AccountState) => {
    googleCtl.removeAll(true);
    saveCtl.removeAll(true);
    deleteCtl.removeAll(true);
    resetCtl.removeAll(true);
    idText.setText(shortId(account.playerId()));
    // After sign-out or Delete account the player is a new guest with a new name (QA B11).
    nameText.setText(profile.displayName);
    const note = (ctl: Phaser.GameObjects.Container, text: string, color: string = CSS.secondary) =>
      ctl.add(scene.add.text(COL_W / 2 - 24, 0, text, plainLabel(24, color)).setOrigin(1, 0.5));
    switch (s.status) {
      case 'disabled':
        note(googleCtl, 'Not in this build');
        break;
      case 'starting':
        note(googleCtl, 'Connecting…');
        break;
      case 'error':
        note(googleCtl, "Can't reach the service", CSS.danger);
        break;
      case 'guest':
        googleCtl.add(makeButton(scene, right(380), 0, 380, 60, 'SIGN IN WITH GOOGLE', () => void linkGoogle(scene), { skin: 'lime', size: 24, icon: 'globe' }));
        break;
      case 'google':
        googleCtl.add(makeButton(scene, right(200), 0, 200, 60, 'SIGN OUT', () =>
          confirm(scene, 'SIGN OUT?', 'Your progress stays in your Google account.\nThis device starts over as a new guest.', 'SIGN OUT', () => void account.signOut()),
        { skin: 'danger', size: 26 }));
        if (s.email) {
          // Sits between the row label and the Sign out button; long addresses lose the middle, not the domain.
          const maxW = COL_W / 2 - 24 - 200 - 24 - (-COL_W / 2 + 24 + 130);
          const t = scene.add.text(right(200) - 124, 0, s.email, plainLabel(22, CSS.white)).setOrigin(1, 0.5);
          const [user, domain = ''] = s.email.split('@');
          for (let n = user.length; t.width > maxW && n > 3; n--) t.setText(`${user.slice(0, n)}…@${domain}`);
          googleCtl.add(t);
        }
        break;
    }
    const online = s.status === 'guest' || s.status === 'google';
    note(saveCtl, !online ? 'Saved on this device' : s.syncing ? 'Saving…' : s.pending ? 'Waiting to save (offline?)' : s.lastSync ? 'All progress saved' : 'On');
    if (online)
      deleteCtl.add(makeButton(scene, right(200), 0, 200, 60, 'DELETE', () =>
        confirm(scene, 'DELETE ACCOUNT?', 'This permanently deletes your progress, coins, gems\nand sign-in. This cannot be undone.', 'DELETE', () =>
          void account.deleteAccount().then(() => toast(scene, 'Account deleted')).catch(() => toast(scene, "Couldn't delete — try again", CSS.danger)),
        ),
      { skin: 'danger', size: 26 }));
    else note(deleteCtl, 'No account on this device');
    // Signed in, progress lives on the server: a device reset would come back on the next sync
    // (QA B10), so only Delete account starts over.
    if (online) note(resetCtl, 'Use Delete account');
    else
      resetCtl.add(makeButton(scene, right(200), 0, 200, 60, 'RESET', () =>
        confirm(scene, 'RESET PROGRESS?', 'This erases your coins, gems, level and stats.\nThis cannot be undone.', 'RESET', () => {
          resetProgress();
          toast(scene, 'Progress reset');
        }),
      { skin: 'danger', size: 26 }));
  };
  const off = account.on(render);
  m.root.once(Phaser.GameObjects.Events.DESTROY, () => off());
  return m;
}

/** Ids fit the row whole (a Firebase uid is 28 chars, a local one 36); only a freak-long one is shortened. Tap copies it. */
const shortId = (id: string) => (id.length > 40 ? `${id.slice(0, 38)}…` : id);

export function confirm(scene: Phaser.Scene, title: string, body: string, okLabel: string, onOk: () => void, onClosed?: () => void) {
  const m = makeModal(scene, 760, 460, title, onClosed, 200);
  m.content.add(scene.add.text(0, -30, body, { ...bodyText(26, CSS.secondary), align: 'center' }).setOrigin(0.5));
  // Cancel is the safe default: neutral blue; the destructive action is red.
  m.content.add(makeButton(scene, -150, 120, 260, 84, 'CANCEL', () => m.close(), { skin: 'primary', size: 34 }));
  m.content.add(makeButton(scene, 150, 120, 260, 84, okLabel, () => { m.close(); onOk(); }, { skin: 'danger', size: 34 }));
  return m;
}

// ── Free Rewards — a timer button for the hourly coins, then a four-step ad ladder ───────
export function openDailyRewards(scene: Phaser.Scene, onClosed?: () => void) {
  const W = 900;
  const H = 820;
  const m = makeModal(scene, W, H, 'FREE REWARDS', onClosed);
  const c = m.content;
  let open = true;

  // Timer button: a grey countdown, green once the hourly coins are ready. Rebuilt when that flips
  // (the amount line of a button can't be relabelled); the countdown is its label.
  const timerY = m.headerY + 110;
  let timer: Button | null = null;
  let timerReady: boolean | null = null;
  const refreshTimer = () => {
    const ready = canClaim();
    if (ready !== timerReady) {
      timerReady = ready;
      timer?.destroy();
      timer = ready
        ? makeButton(scene, 0, timerY, 460, 120, 'COLLECT NOW', () => {
          if (!economy.claimTimedChest('hourly').ok) return;
          Sfx.coins();
          Sfx.vibrate(40);
          toast(scene, `+${ECONOMY.hourlyCoins} coins`, CSS.gold);
          refresh();
        }, { skin: 'lime', size: 30, price: { text: `${ECONOMY.hourlyCoins}`, icon: 'coin' } })
        : makeButton(scene, 0, timerY, 460, 120, 'COLLECT IN', () => {}, { skin: 'lime', size: 30 });
      if (!ready) timer.setEnabled(false);
      c.add(timer);
    }
    if (!ready && timer) timer.setLabel(`COLLECT IN ${formatCountdown(chestRemainingMs())}`);
  };

  // The ladder: claimed rows read "Collected", the next row is green, later rows are grey.
  const ROW_W = W - 100;
  const rowsTop = timerY + 135;
  const ladder = scene.add.container(0, 0);
  c.add(ladder);
  let drawnStep = -1;
  const drawLadder = () => {
    const { step } = economy.ladderState();
    if (step === drawnStep) return;
    drawnStep = step;
    ladder.removeAll(true);
    economy.ladderRows().forEach((r, i) => {
      const y = rowsTop + i * 112;
      const done = i < step;
      const next = i === step;
      const g = scene.add.graphics();
      g.fillStyle(next ? 0x1a3a8a : 0x0e1f4f, next ? 0.95 : 0.75).fillRoundedRect(-ROW_W / 2, y - 50, ROW_W, 100, 16);
      ladder.add(g);
      const ix = -ROW_W / 2 + 80;
      const icon = r.kind === 'pack'
        ? chestImage(scene, ix, y, 'basic', 84)
        : r.kind === 'gems'
          ? scene.add.image(ix, y, 'gem').fitSize(64)
          : scene.add.image(ix, y, coinStackTexture(scene)).fitSize(i === 0 ? 64 : 84);
      const label = scene.add
        .text(-ROW_W / 2 + 170, y, r.kind === 'pack' ? 'Silver pack\nOpens immediately' : r.kind === 'gems' ? `${r.gems}` : `${r.coins}`, r.kind === 'pack' ? plainLabel(24, CSS.secondary) : gameLabel(38))
        .setOrigin(0, 0.5);
      if (done) {
        icon.setAlpha(0.45);
        label.setAlpha(0.45);
      }
      ladder.add([icon, label]);
      if (done) {
        ladder.add(scene.add.text(ROW_W / 2 - 50, y, 'Collected', gameLabel(32)).setOrigin(1, 0.5));
        return;
      }
      const btn = makeButton(scene, ROW_W / 2 - 150, y, 250, 76, '▶ COLLECT', () => {
        void watchAd(scene, 'ladder', String(i + 1)).then((res) => {
          if (!open || !res.ok) return;
          if (res.contents) playChestReveal(scene, 'basic', res.contents, () => open && refresh());
          else refresh();
        });
      }, { skin: 'lime', size: 28 });
      btn.setEnabled(next && economy.adOffer('ladder', String(i + 1)).ok);
      ladder.add(btn);
    });
  };

  const footer = scene.add.text(0, H / 2 - 56, '', plainLabel(24, CSS.secondary)).setOrigin(0.5);
  c.add(footer);

  const refresh = () => {
    if (!open) return;
    refreshTimer();
    drawLadder();
    const { step, remainingMs } = economy.ladderState();
    footer.setText(step > 0 ? `Resets in ${formatCountdown(remainingMs)}` : 'Watch an ad to start');
  };
  refresh();
  const ev = scene.time.addEvent({ delay: 1000, loop: true, callback: refresh });
  m.root.once(Phaser.GameObjects.Events.DESTROY, () => {
    open = false;
    ev.remove();
  });
  return m;
}

// ── Country picker — A–Z jump strip and a paged grid of every country ───────────────────
export function openCountryPicker(scene: Phaser.Scene, onPicked?: () => void) {
  const W = 1500;
  const H = 900;
  const m = makeModal(scene, W, H, 'PLAYING FOR', undefined, 150);
  const c = m.content;
  const all = countriesByName();
  const COLS = 4;
  const ROWS = 6;
  const PER = COLS * ROWS;
  const pages = Math.ceil(all.length / PER);
  const current = all.findIndex((k) => k.code === profile.country);
  let page = Math.max(0, Math.floor(current / PER));

  // A–Z: jump to the page with the first country starting with that letter.
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const stripY = m.headerY + 96;
  letters.forEach((L, i) => {
    const first = all.findIndex((k) => k.name.toUpperCase().startsWith(L));
    const t = scene.add.text(-W / 2 + 110 + i * ((W - 220) / 25), stripY, L, gameLabel(30, first < 0 ? 'rgba(255,255,255,0.25)' : CSS.white)).setOrigin(0.5);
    if (first >= 0) t.setInteractive({ useHandCursor: true }).on('pointerup', () => {
      Sfx.click();
      page = Math.floor(first / PER);
      draw();
    });
    c.add(t);
  });

  const grid = scene.add.container(0, 0);
  c.add(grid);
  const pageText = scene.add.text(0, H / 2 - 60, '', plainLabel(26, CSS.secondary)).setOrigin(0.5);
  c.add(pageText);
  const prev = makeButton(scene, -200, H / 2 - 60, 120, 70, '◀', () => { page = Math.max(0, page - 1); draw(); }, { skin: 'primary', size: 30 });
  const next = makeButton(scene, 200, H / 2 - 60, 120, 70, '▶', () => { page = Math.min(pages - 1, page + 1); draw(); }, { skin: 'primary', size: 30 });
  c.add([prev, next]);

  const cellW = 330;
  const cellH = 82;
  const draw = () => {
    grid.removeAll(true);
    all.slice(page * PER, page * PER + PER).forEach((k, i) => {
      const x = (i % COLS - (COLS - 1) / 2) * (cellW + 20);
      const y = stripY + 100 + Math.floor(i / COLS) * (cellH + 14);
      const on = k.code === profile.country;
      const g = scene.add.graphics();
      g.fillStyle(on ? 0x2f9e44 : 0x0e1f4f, on ? 1 : 0.75).fillRoundedRect(x - cellW / 2, y - cellH / 2, cellW, cellH, 14);
      if (on) g.lineStyle(3, 0xffffff, 0.9).strokeRoundedRect(x - cellW / 2, y - cellH / 2, cellW, cellH, 14);
      const flagT = scene.add.text(x - cellW / 2 + 22, y, flagEmoji(k.code), gameLabel(36)).setOrigin(0, 0.5);
      const name = scene.add.text(x - cellW / 2 + 82, y, k.name, plainLabel(24)).setOrigin(0, 0.5);
      name.setScale(Math.min(1, (cellW - 100) / Math.max(1, name.width)));
      const hit = scene.add.rectangle(x, y, cellW, cellH, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => {
        Sfx.click();
        profile.country = k.code;
        commitProfile();
        m.close();
        onPicked?.();
      });
      grid.add([g, flagT, name, hit]);
    });
    pageText.setText(`${page + 1} / ${pages}`);
    prev.setEnabled(page > 0);
    next.setEnabled(page < pages - 1);
  };
  draw();
  return m;
}

// ── Profile — tap the header tile: who you are, your best archers, your stats ─────────────
export function openProfile(scene: Phaser.Scene) {
  const W = 1480;
  const H = 900;
  const m = makeModal(scene, W, H, 'PROFILE');
  const c = m.content;

  // Identity: photo tile, name, level + XP, account
  const y0 = m.headerY + 150;
  c.add(profileTile(scene, -W / 2 + 140, y0, 150, () => {}));
  const nx = -W / 2 + 250;
  c.add(scene.add.text(nx, y0 - 40, profile.displayName, gameLabel(48)).setOrigin(0, 0.5));
  c.add(scene.add.image(nx + 26, y0 + 34, 'star').fitSize(60));
  c.add(scene.add.text(nx + 26, y0 + 35, String(profile.level), gameLabel(profile.level >= 10 ? 22 : 26)).setOrigin(0.5));
  c.add(progressPill(scene, nx + 70 + 190, y0 + 34, 380, 34, profile.xp, xpToAdvance(profile.level), undefined, COLORS.gold));
  const acct = scene.add.text(nx, y0 + 84, '', bodyText(20, CSS.secondary, 800)).setOrigin(0, 0.5);
  c.add(acct);
  const off = account.on((s) => acct.setText(s.status === 'google' ? `Google · ${s.email ?? 'signed in'}` : s.status === 'guest' ? 'Guest — sign in from Settings' : 'Saved on this device'));

  // Playing for: flag + code, and Change (the country picker).
  const cx = W / 2 - 230;
  c.add(scene.add.text(cx, y0 - 58, 'Playing for', plainLabel(26)).setOrigin(0.5));
  const flag = scene.add.text(cx, y0 - 6, '', gameLabel(44)).setOrigin(0.5);
  c.add(flag);
  const showCountry = () => flag.setText(profile.country ? `${flagEmoji(profile.country)} ${profile.country}` : 'Not set');
  showCountry();
  c.add(makeButton(scene, cx, y0 + 62, 220, 66, 'CHANGE', () => openCountryPicker(scene, showCountry), { skin: 'lime', size: 28 }));
  m.root.once(Phaser.GameObjects.Events.DESTROY, () => off());

  // Stat tiles, two across: all time, or just this week (the CURRENT WEEK box).
  const tiles: Phaser.GameObjects.Text[] = [];
  const TW = 660;
  const TH = 96;
  const labels = ['MATCHES PLAYED', 'HEADSHOTS', 'WINS', 'FLAWLESS WINS', 'WIN RATE', 'WORLD RANK (WEEK)', 'CURRENT WIN STREAK', 'BEST WIN STREAK'];
  labels.forEach((label, i) => {
    const x = (i % 2 ? 1 : -1) * (TW / 2 + 12);
    const y = -60 + Math.floor(i / 2) * (TH + 16);
    const g = scene.add.graphics();
    g.fillStyle(0x3d7be0, 1).fillRoundedRect(x - TW / 2, y - TH / 2, TW, TH, 12);
    g.fillStyle(0x10265a, 1).fillRoundedRect(x - TW / 2, y - TH / 2, TW, 40, { tl: 12, tr: 12, bl: 0, br: 0 });
    c.add(g);
    c.add(scene.add.text(x, y - TH / 2 + 20, label, bodyText(22, CSS.white, 800)).setOrigin(0.5));
    const v = scene.add.text(x, y + 20, '', gameLabel(38)).setOrigin(0.5);
    c.add(v);
    tiles.push(v);
  });
  let weekly = false;
  let rankText = '…';
  const showStats = () => {
    const t = profile.eco.totals;
    const wk = profile.eco.weekStats;
    const wins = weekly ? wk.wins : profile.wins;
    const played = weekly ? wk.matches : profile.wins + profile.losses;
    const values = [
      formatNumber(played),
      formatNumber(weekly ? wk.headshots : t.headshots),
      formatNumber(wins),
      formatNumber(weekly ? wk.flawless : t.flawless),
      played ? `${Math.round((wins / played) * 100)}%` : '—',
      rankText,
      formatNumber(t.winStreak),
      formatNumber(weekly ? wk.bestStreak : t.bestStreak),
    ];
    values.forEach((v, i) => tiles[i]!.setText(v));
  };
  // World rank is this week's place on the weekly leaderboard, so it needs the server.
  void account.readLeaderboard().then((board) => {
    if (!tiles[5]?.active) return;
    rankText = board ? (board.me ? `#${formatNumber(board.me.rank)}` : 'Unranked') : '—';
    showStats();
  });
  showStats();

  // CURRENT WEEK check box, bottom right.
  const cbX = W / 2 - 90;
  const cbY = 370;
  const box = scene.add.graphics();
  const tick = scene.add.text(cbX, cbY, '✓', gameLabel(44)).setOrigin(0.5).setVisible(false);
  const drawBox = () => {
    box.clear();
    box.fillStyle(weekly ? COLORS.success : 0x1b3f8f, 1).fillRoundedRect(cbX - 30, cbY - 30, 60, 60, 12);
    box.lineStyle(3, 0xffffff, 0.6).strokeRoundedRect(cbX - 30, cbY - 30, 60, 60, 12);
    tick.setVisible(weekly);
  };
  drawBox();
  c.add([scene.add.text(cbX - 50, cbY, 'CURRENT WEEK', gameLabel(28)).setOrigin(1, 0.5), box, tick]);
  const hit = scene.add.rectangle(cbX - 130, cbY, 400, 80, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
  hit.on('pointerup', () => {
    weekly = !weekly;
    Sfx.click();
    drawBox();
    showStats();
  });
  c.add(hit);
  return m;
}

/** Sign in with Google from Settings, with the A1 "already used" choice (ONLINE_AND_ACCOUNTS.md). */
async function linkGoogle(scene: Phaser.Scene) {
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
}
