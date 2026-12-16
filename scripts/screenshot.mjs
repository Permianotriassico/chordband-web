// Dev-only visual check helper. Usage: node scripts/screenshot.mjs [baseUrl] [outDir]
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';

const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].filter(Boolean);
const executablePath = candidates.find((p) => existsSync(p));
if (!executablePath) throw new Error('No local Chrome/Edge executable found; set CHROME_PATH');

const baseUrl = process.argv[2] || 'http://127.0.0.1:4173/';
const outDir = process.argv[3] || 'D:/OpenCode/temp';
const browser = await chromium.launch({ executablePath, headless: true });

async function shot(name, viewport, opts = {}) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: opts.scale ?? 1,
    isMobile: Boolean(opts.mobile),
    hasTouch: Boolean(opts.mobile),
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="score-grid"]');
  if (opts.before) await opts.before(page);
  await page.waitForTimeout(opts.wait ?? 350);
  const path = `${outDir}/${name}.png`;
  await page.screenshot({ path, fullPage: false });
  console.log(`${name}: ${path}${errors.length ? ` | errors: ${errors.join(' | ')}` : ''}`);
  await context.close();
  return errors;
}

await shot('cb_desktop', { width: 1440, height: 900 });
await shot('cb_portrait', { width: 390, height: 844 }, { mobile: true, scale: 2 });
await shot('cb_portrait_clean', { width: 390, height: 844 }, {
  mobile: true,
  scale: 2,
  before: async (page) => {
    // Collapse the touch keypad so more of the score is visible.
    const toggle = page.locator('[data-testid="keypad-toggle"]');
    if (await toggle.count()) await toggle.first().click();
  },
});
await browser.close();
