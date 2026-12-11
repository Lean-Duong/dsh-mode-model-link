import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('D:/dsh/profiles/web/node_modules/playwright');
const port = process.argv[2] || '3219';
const key = process.argv[3] || 'rc5-stranger';
const token = fs.readFileSync(`D:/dsh-stage/logs/${key}.token`, 'utf8').trim();
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Users/Duong_Bao/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe', args: ['--no-sandbox'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto(`http://127.0.0.1:${port}/?token=${token}`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);
const html = await page.content();
console.log('page errors:', errs.slice(0, 5));
console.log('has model-per-mode markers anywhere:', /dsh-model-per-mode|Switch mode|mode-picker/i.test(html));
for (const sel of ['[data-dsh-model-per-mode]', '[data-slot="conversation.session.header.utilities"]', '[data-slot="settings.section"]']) {
  console.log(sel, 'count=', await page.locator(sel).count());
}
console.log('header slot html:', (await page.locator('[data-slot="conversation.session.header.utilities"]').innerHTML().catch(() => '')).slice(0, 2000));
await browser.close();
