// Render the two approved Design Studio frames to full-page PNGs for the README.
// Frames: chat-frame.html (real composer capture) + settings-b.html (anatomy).
// Usage: node scripts/render-figures.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const outDir = path.join(root, 'assets');
const frames = [
  { name: 'ui-composer.png', file: path.join(root, 'assets', 'src', 'ui', 'chat-frame.html') },
  { name: 'ui-settings-anatomy.png', file: path.join(root, 'assets', 'src', 'ui', 'settings-b.html') },
];

const localRequire = createRequire(here + '/');
const playwright = process.env.DSH_SMOKE_PLAYWRIGHT || 'D:/dsh/profiles/web/node_modules/playwright';
const chromium = process.env.DSH_SMOKE_CHROMIUM || 'C:/Users/Duong_Bao/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe';
const { chromium: pw } = localRequire(playwright);
const browser = await pw.launch({ headless: true, executablePath: chromium, args: ['--no-sandbox'] });
try {
  const context = await browser.newContext({
    viewport: { width: 1160, height: 800 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  for (const fig of frames) {
    if (!fs.existsSync(fig.file)) { console.error(`missing frame: ${fig.file}`); process.exit(2); }
    await page.goto(pathToFileURL(fig.file).href, { waitUntil: 'networkidle', timeout: 20000 });
    // Wait for webfonts so metrics match the approved Design Studio screenshot.
    await page.evaluate(() => document.fonts.ready);
    const out = path.join(outDir, fig.name);
    await page.screenshot({ path: out, fullPage: true });
    const size = fs.statSync(out).size;
    console.log(`rendered ${out} (${(size / 1024).toFixed(1)} KB)`);
  }
} finally { await browser.close(); }
