// Renders art/icon.svg into the app's icons: the Android launcher icons (adaptive foreground and
// background layers, plus the legacy square and round icons for older launchers), the splash
// screens, and the web icon. Needs Playwright with a Chromium (not a project dependency):
//   node scripts/make-icons.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const res = path.join(root, 'android/app/src/main/res');
const svg = fs.readFileSync(path.join(root, 'art/icon.svg'), 'utf8');
const DENS = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

/** The icon as an <svg> string: which layers, which part of the canvas, and a clip shape. */
function variant({ layers = ['bg', 'fg'], view = '0 0 108 108', clip = null }) {
  let s = svg.replace(/viewBox="[^"]*"/, `viewBox="${view}"`).replace(/ width="108" height="108"/, ' width="100%" height="100%"');
  for (const id of ['bg', 'fg']) if (!layers.includes(id)) s = s.replace(`<g id="${id}">`, `<g id="${id}" style="display:none">`);
  if (clip) {
    const [x, y, w] = view.split(' ').map(Number);
    const shape = clip === 'round' ? `<circle cx="${x + w / 2}" cy="${y + w / 2}" r="${w / 2}"/>` : `<rect x="${x}" y="${y}" width="${w}" height="${w}" rx="${w * 0.2}"/>`;
    s = s.replace('<defs>', `<defs><clipPath id="shape">${shape}</clipPath>`)
      .replace('<g id="bg"', '<g clip-path="url(#shape)"><g id="bg"').replace(/<\/svg>\s*$/, '</g></svg>');
  }
  return s;
}

(async () => {
  const b = await chromium.launch();
  const page = await b.newPage();
  const shot = async (svgText, w, h, file, bgColor = null, scale = 1) => {
    await page.setViewportSize({ width: w, height: h });
    const size = Math.round(Math.min(w, h) * scale);
    await page.setContent(`<html><body style="margin:0;width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center;background:${bgColor || 'transparent'}">
      <div style="width:${size}px;height:${size}px">${svgText}</div></body></html>`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await page.screenshot({ path: file, omitBackground: !bgColor });
    console.log(path.relative(root, file), `${w}x${h}`);
  };
  // Legacy icons show the middle of the canvas, with a little margin round the artwork.
  const legacyView = '16 16 76 76';
  for (const [d, k] of Object.entries(DENS)) {
    const dir = path.join(res, `mipmap-${d}`);
    await shot(variant({ layers: ['fg'] }), 108 * k, 108 * k, path.join(dir, 'ic_launcher_foreground.png'));
    await shot(variant({ layers: ['bg'] }), 108 * k, 108 * k, path.join(dir, 'ic_launcher_background.png'));
    await shot(variant({ view: legacyView, clip: 'square' }), 48 * k, 48 * k, path.join(dir, 'ic_launcher.png'));
    await shot(variant({ view: legacyView, clip: 'round' }), 48 * k, 48 * k, path.join(dir, 'ic_launcher_round.png'));
  }
  // Splash screens: the icon in the middle of the sky's blue.
  for (const dir of fs.readdirSync(res).filter((n) => n.startsWith('drawable'))) {
    const f = path.join(res, dir, 'splash.png');
    if (!fs.existsSync(f)) continue;
    const buf = fs.readFileSync(f);
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    await shot(variant({ view: legacyView, clip: 'square' }), w, h, f, '#2c5a96', 0.36);
  }
  // The web app's icon (favicon, home-screen icon).
  await shot(variant({ view: legacyView, clip: 'square' }), 512, 512, path.join(root, 'public/icon-512.png'));
  await shot(variant({ view: legacyView, clip: 'square' }), 192, 192, path.join(root, 'public/icon-192.png'));
  await b.close();
})();
