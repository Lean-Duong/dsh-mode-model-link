// Capture the real composer + mode-popover from an isolated devrig staging
// instance. Output: assets/src/ui/raw/composer.png (gitignored).
// Usage: node scripts/capture-ui.mjs --url "http://127.0.0.1:3212/?token=..." [--out path]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, dflt = '') => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
const url = arg('url');
if (!url) { console.error('usage: node scripts/capture-ui.mjs --url <staging-url>'); process.exit(1); }
const out = path.resolve(arg('out', path.join(here, '..', 'assets', 'src', 'ui', 'raw', 'composer.png')));
fs.mkdirSync(path.dirname(out), { recursive: true });

const localRequire = createRequire(here + '/');
const playwright = process.env.DSH_SMOKE_PLAYWRIGHT || 'D:/dsh/profiles/web/node_modules/playwright';
const chromium = process.env.DSH_SMOKE_CHROMIUM || 'C:/Users/Duong_Bao/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe';
const { chromium: pw } = localRequire(playwright);
const browser = await pw.launch({ headless: true, executablePath: chromium, args: ['--no-sandbox'] });
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForTimeout(4000);

  // First-run preview notice: click Continue, then remove the leftover inert
  // onboarding wrapper (Playwright refuses clicks on inert elements).
  const cont = page.getByText('Continue', { exact: true }).first();
  if (await cont.isVisible().catch(() => false)) {
    await cont.click();
    await page.waitForTimeout(1500);
  }
  await page.evaluate(() => {
    const chip = document.querySelector('[data-dsh-model-per-mode="composer-chip"]');
    if (!chip) return;
    let n = chip;
    while (n && !n.hasAttribute('inert')) n = n.parentElement;
    if (n) n.remove();
  });

  const chip = page.locator('[data-dsh-model-per-mode="composer-chip"]').first();
  const chipVisible = await chip.isVisible().catch(() => false);
  if (!chipVisible) { console.error('composer chip not visible; is chipPlacement=composer?'); process.exit(2); }

  await chip.click();
  await page.waitForTimeout(600);
  const pop = page.locator('[data-dsh-model-per-mode="popover"]').first();
  await pop.waitFor({ state: 'visible', timeout: 5000 });

  // Diagnostics: report the exact mode ids and rows we can see.
  const rows = await page.locator('[data-dsh-model-per-mode^="row-"]').evaluateAll(
    els => els.map(e => e.getAttribute('data-dsh-model-per-mode'))
  );
  console.log('visible popover rows:', rows.join(', '));

  const popBox = await pop.boundingBox();
  const chipBox = await chip.boundingBox();
  const pad = 28;
  const clip = {
    x: Math.max(0, Math.min(popBox.x, chipBox.x) - pad),
    y: Math.max(0, popBox.y - pad),
    width: Math.min(1280, Math.max(popBox.width, chipBox.width) + pad * 2 + 160),
    height: (chipBox.y + chipBox.height) - popBox.y + pad * 2,
  };
  await page.screenshot({ path: out, clip });
  console.log(`captured ${out} (${Math.round(clip.width)}x${Math.round(clip.height)} CSS px, 2x)`);
} finally { await browser.close(); }
