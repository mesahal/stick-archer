// Source images for `capacitor-assets generate` (npm run android:assets): the app icon and the
// splash, made from the game's own art. Replace assets/icon.png or assets/splash.png with real
// artwork any time and re-run the npm script.
import sharp from 'sharp';

const BLUE = '#1d4fb8';
const portrait = 'public/assets/portraits/adventurer.jpg';

/** The adventurer portrait in a white-ringed circle on royal blue. */
async function badge(size) {
  const inner = Math.round(size * 0.86);
  const mask = Buffer.from(`<svg width="${inner}" height="${inner}"><circle cx="${inner / 2}" cy="${inner / 2}" r="${inner / 2}"/></svg>`);
  const face = await sharp(portrait).resize(inner, inner).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
  const ring = Buffer.from(
    `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - size * 0.03}" fill="${BLUE}" stroke="#ffffff" stroke-width="${size * 0.05}"/></svg>`,
  );
  return sharp(ring).composite([{ input: face, gravity: 'center' }]).png().toBuffer();
}

const icon = await sharp({ create: { width: 1024, height: 1024, channels: 4, background: BLUE } })
  .composite([{ input: await badge(760), gravity: 'center' }])
  .png()
  .toFile('assets/icon.png');

// Solid blue, not the menu photo: photographic PNG splashes add ~10 MB to the APK.
for (const name of ['splash.png', 'splash-dark.png']) {
  await sharp({ create: { width: 2732, height: 2732, channels: 4, background: BLUE } })
    .composite([{ input: await badge(700), gravity: 'center' }])
    .png()
    .toFile(`assets/${name}`);
}
console.log('assets/icon.png', icon.width, '×', icon.height, '+ assets/splash.png, assets/splash-dark.png');
