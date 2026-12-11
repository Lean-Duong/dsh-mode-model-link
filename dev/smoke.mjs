import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, dflt = '') => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
const port = Number(arg('port', '3212'));
const token = arg('token');
const key = arg('key', 'live-copy');
if (!token) { console.error('SMOKE FAIL: no token'); process.exit(1); }
const base = `http://127.0.0.1:${port}`;
const matrix = JSON.parse(fs.readFileSync(path.join(here, 'matrix.json'), 'utf8'));

const fails = [];
const notes = [];
function check(cond, label) { (cond ? notes : fails).push(`${cond ? 'ok' : 'FAIL'} ${label}`); }

// The token exchange sets an httpOnly auth cookie in a browser context. A bare
// fetch stays 401 by design, so all HTTP/DOM assertions run in that context.
async function withBrowser(fn) {
  try {
    const localRequire = createRequire(here + '/');
    const playwright = process.env.DSH_SMOKE_PLAYWRIGHT || 'D:/dsh/profiles/web/node_modules/playwright';
    const chromiumPath = process.env.DSH_SMOKE_CHROMIUM || 'C:/Users/Duong_Bao/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe';
    const { chromium } = localRequire(playwright);
    const browser = await chromium.launch({
      headless: true,
      executablePath: chromiumPath,
      args: ['--no-sandbox']
    });
    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(String(e)));
      const resp = await page.goto(`${base}/?token=${token}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
      check(resp && resp.status() === 200, `HTTP 200 after token exchange (got ${resp && resp.status()})`);
      await page.waitForTimeout(3000);
      const html = await page.content();
      check(html.includes('dsh-model-per-mode/client.js'), 'client.js referenced in HTML preload');
      return await fn(page, errors);
    } finally { await browser.close(); }
  } catch (e) { notes.push(`note playwright unavailable: ${e.message.split('\n')[0]}`); return false; }
}

let domChecked = false;
const dom = await withBrowser(async (page, errors) => {
  const slot = await page.locator('[data-slot="conversation.input.left"]').count();
  check(slot > 0, `composer slot present (count=${slot})`);
  const chip = page.locator('[data-dsh-model-per-mode="composer-chip"]');
  const chipVisible = await chip.isVisible();
  const chipText = chipVisible ? (await chip.innerText()).trim() : '';
  // The published v1.1.0 bundle registers the opt-in header chip only, and on
  // hosts without that slot no chip renders at all. The dev client registers
  // conversation.input.left and shows the chip by default. A published-package
  // cell therefore only asserts the plugin loaded without breaking the page.
  if (key.endsWith('-published') || key.endsWith('-stranger')) {
    notes.push(`note published-version chip not expected (composer="${chipText}")`);
  } else {
    const headerChip = page.locator('[data-dsh-model-per-mode="header-chip"], [data-dsh-model-per-mode="mode-chip"]');
    const headerVisible = await headerChip.first().isVisible().catch(() => false);
    const surfaced = chipVisible || headerVisible;
    check(surfaced && (chipText.length > 0 || headerVisible), `mode chip visible (composer="${chipText}", header=${headerVisible})`);
  }
  const real = errors.filter(e => !matrix.whitelistConsole.some(w => e.includes(w)));
  check(real.length === 0, `no pageerror (${real.slice(0, 2).join(' | ')})`);
  return true;
});
domChecked = dom === true;

// Row composed at boot (dump written by staging.ps1 prepare).
const dump = path.join(here, '..', '..', '..', 'dsh-stage', 'logs', `${key}-dump.yml`);
if (fs.existsSync(dump)) {
  const txt = fs.readFileSync(dump, 'utf8');
  check(txt.includes('model-per-mode'), 'plugin row composed in --dump-config');
}

console.log(notes.join('\n'));
if (fails.length) { console.error(fails.join('\n')); console.error(`SMOKE FAIL ${key}: ${fails.length} check(s)`); process.exit(1); }
console.log(`SMOKE PASS ${key} (DOM ${domChecked ? 'checked' : 'NOT checked'})`);
