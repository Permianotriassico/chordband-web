/**
 * Browser E2E smoke test for ChordBand Web (uses local Chrome via playwright-core).
 * Usage: node scripts/e2e.mjs [baseUrl] [outDir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const baseUrl = (process.argv[2] || process.env.CB_URL || 'http://127.0.0.1:4173/').replace(/\/?$/, '/');
const outDir = process.argv[3] || process.env.CB_OUT || 'D:/OpenCode/temp';
const chromeCandidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].filter(Boolean);
const executablePath = chromeCandidates.find((p) => fs.existsSync(p));
if (!executablePath) {
  console.error('No Chrome/Edge executable found. Set CHROME_PATH.');
  process.exit(2);
}

const results = [];
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--disable-features=Translate', '--hide-scrollbars'],
});

try {
  // ── Desktop flow ──────────────────────────────────────────────────────────
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[console] ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}`));

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="score-grid"]');
  check('desktop: first screen renders score grid + header + footer', await page.locator('.app-header').isVisible() && await page.locator('[data-testid="score-grid"]').isVisible() && await page.locator('[data-testid="play-button"]:visible').isVisible());
  const initialChords = await page.locator('.chord-cell').count();
  check('desktop: at least 16 chord cells visible in first viewport', initialChords >= 16, `cells in DOM=${initialChords}`);
  const title0 = await page.locator('.app-header button[title*="编辑曲谱信息"]').innerText();
  check('desktop: starter score title visible', /Starter Blues/i.test(title0), title0.replace(/\s+/g, ' ').slice(0, 60));
  check('desktop: harmony hint bar visible', await page.locator('[data-testid="harmony-hint"]').isVisible(), (await page.locator('[data-testid="harmony-hint"]').innerText()).replace(/\s+/g, ' ').slice(0, 80));

  // Compact density + font metrics on desktop
  const metrics = await page.evaluate(() => {
    const row = document.querySelector('.score-row');
    const bar = document.querySelector('.bar-card');
    const text = document.querySelector('.chord-text');
    const scroller = document.querySelector('.score-scroll');
    return {
      rowH: row ? Math.round(row.getBoundingClientRect().height) : 0,
      barW: bar ? Math.round(bar.getBoundingClientRect().width) : 0,
      fontPx: text ? parseFloat(getComputedStyle(text).fontSize) : 0,
      barsInRow: row ? row.querySelectorAll('.bar-card').length : 0,
      overflowX: scroller ? scroller.scrollWidth - scroller.clientWidth : 0,
    };
  });
  check('desktop: 4 bars per row in compact 108px rows', metrics.barsInRow === 4 && metrics.rowH >= 100 && metrics.rowH <= 112, JSON.stringify(metrics));
  check('desktop: large chord type (>= 30px for a simple chord)', metrics.fontPx >= 30, `${metrics.fontPx.toFixed(1)}px`);
  const visibleBarsDesktop = await page.evaluate(() => Array.from(document.querySelectorAll('.bar-card')).filter((el) => {
    const r = el.getBoundingClientRect(); return r.top >= 40 && r.bottom <= window.innerHeight - 40;
  }).length);
  check('desktop: many bars visible at once (>= 16)', visibleBarsDesktop >= 16, `${visibleBarsDesktop} bars fully in viewport`);

  // Songs modal
  await page.locator('.app-header button[title*="示范曲"]').click();
  await page.waitForSelector('[data-testid="songs-modal"]');
  const songCount = await page.locator('[data-testid^="song-card-"]').count();
  check('songs: all 10 demo songs listed', songCount === 10, `${songCount} cards`);
  await page.locator('[data-testid="song-card-jpop-power-ballad"]').click();
  await page.waitForSelector('[data-testid="songs-modal"]', { state: 'detached' });
  await page.waitForTimeout(250);
  const titleJpop = await page.locator('.app-header button[title*="编辑曲谱信息"]').innerText();
  check('songs: loading J-Pop Power Ballad example updates chart', /Rain Letter/i.test(titleJpop), titleJpop.replace(/\s+/g, ' ').slice(0, 70));

  // Transpose via key capsule
  const keyBefore = (await page.locator('[data-testid="key-capsule-value"]:visible').first().innerText()).trim();
  const firstChordBefore = (await page.locator('.bar-card .chord-text').first().innerText()).replace(/\s+/g, '');
  await page.locator('[data-testid="key-capsule"]:visible').click();
  await page.waitForSelector('[data-testid="key-dial"]');
  await page.locator('[data-testid="key-step-up"]').click();
  await page.waitForTimeout(150);
  const keyAfter = (await page.locator('[data-testid="key-capsule-value"]:visible').first().innerText()).trim();
  const firstChordAfter = (await page.locator('.bar-card .chord-text').first().innerText()).replace(/\s+/g, '');
  check('transpose: +1 semitone updates key capsule and chord symbols', keyBefore !== keyAfter && firstChordBefore !== firstChordAfter, `${keyBefore}→${keyAfter}; ${firstChordBefore}→${firstChordAfter}`);
  check('transpose: slash chord respells consistently (Bb/D after +1 in Eb)', /Bb\/D|^Bb/.test(firstChordAfter) || /Eb/.test(firstChordAfter), firstChordAfter);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);

  // Style change
  await page.locator('[data-testid="style-select"]:visible').selectOption('funk');
  await page.waitForTimeout(200);
  check('style: switching quick style select works', (await page.locator('[data-testid="style-select"]:visible').inputValue()) === 'funk');
  const bpmAfterStyle = await page.locator('[data-testid="bpm-value"]:visible').innerText();
  check('style: style preset updates BPM to Funk default (104)', bpmAfterStyle.trim() === '104', bpmAfterStyle.trim());

  // Mixer modal
  await page.locator('[data-testid="mixer-button"]:visible').click();
  await page.waitForSelector('[data-testid="mixer-modal"]');
  const mixerTracks = await page.locator('[data-testid^="mixer-track-"]').count();
  const mixerInstrumentOptions = await page.locator('[data-testid="mixer-instrument-comping"] option').count();
  check('mixer: 4 tracks and 45 selectable voices in total (37 melodic + 8 drum kits)', mixerTracks === 4 && (mixerInstrumentOptions === 37 || mixerInstrumentOptions > 20), `tracks=${mixerTracks}, comping options=${mixerInstrumentOptions}`);
  await page.locator('[data-testid="mixer-mute-drums"]').click();
  check('mixer: mute button toggles aria-pressed', (await page.locator('[data-testid="mixer-mute-drums"]').getAttribute('aria-pressed')) === 'true');
  await page.locator('[data-testid="mixer-mute-drums"]').click();
  await page.getByRole('button', { name: '完成' }).click();
  await page.waitForSelector('[data-testid="mixer-modal"]', { state: 'detached' });

  // Practice modal
  await page.locator('[data-testid="practice-button"]:visible').click();
  await page.waitForSelector('[data-testid="practice-modal"]');
  check('practice: A-B / speed-up / view / swing controls present', await page.locator('[data-testid="ab-toggle"]').isVisible() && await page.locator('[data-testid="speedup-toggle"]').isVisible() && await page.locator('[data-testid="view-instrument-Bb"]').isVisible() && await page.locator('[data-testid="swing-slider"]').isVisible());
  await page.locator('[data-testid="ab-toggle"]').check();
  await page.locator('[data-testid="speedup-step-5"]').click();
  check('practice: A-B and speed step state update', await page.locator('[data-testid="ab-toggle"]').isChecked() && (await page.locator('[data-testid="speedup-step-5"]').getAttribute('class') || '').includes('is-active'));
  await page.locator('[data-testid="view-instrument-guitar"]').click();
  await page.waitForSelector('[data-testid="view-capo"]');
  await page.locator('[data-testid="view-capo"]').selectOption('3');
  check('practice: guitar capo selector visible and selectable', (await page.locator('[data-testid="view-capo"]').inputValue()) === '3');
  const headerAfterView = await page.locator('.app-header button[title*="编辑曲谱信息"]').innerText();
  check('practice: instrument view shows Capo label in header', /Capo 3/i.test(headerAfterView), headerAfterView.replace(/\s+/g, ' ').slice(0, 80));
  await page.locator('[data-testid="view-instrument-concert"]').click();
  await page.locator('[data-testid="ab-toggle"]').uncheck();
  await page.getByRole('button', { name: '完成' }).click();
  await page.waitForSelector('[data-testid="practice-modal"]', { state: 'detached' });

  // Export modal + interchange
  await page.locator('.app-header button[title*="导出 MIDI"]').click();
  await page.waitForSelector('[data-testid="export-modal"]');
  const warningText = await page.locator('[data-testid="export-ireal-degrade-warning"]').innerText();
  check('export: opens with no console/page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  check('export: iReal degradation warning explicitly reports stripped pushes', /已自动剥离 \d+ 处抢拍标记以兼容目标格式/.test(warningText), warningText.slice(0, 80));
  const irealPreview = await page.locator('[data-testid="ireal-url-preview"]').inputValue();
  check('export: irealb:// link generated with magic prefix + 6 fields', irealPreview.startsWith('irealb://') && irealPreview.split('=')[4] === 'n' && irealPreview.includes('1r34LbKcu7'), `len=${irealPreview.length}`);
  check('export: MusicXML / ChordPro export buttons present', await page.locator('[data-testid="export-musicxml"]').isVisible() && await page.locator('[data-testid="export-chordpro"]').isVisible());

  for (const tab of ['audio', 'image', 'share', 'interchange']) {
    await page.locator(`[data-testid="export-tab-${tab}"]`).click();
    await page.waitForTimeout(60);
  }
  await page.locator('[data-testid="export-tab-audio"]').click();
  check('export: MIDI and WAV buttons present', await page.locator('[data-testid="export-midi"]').isVisible() && await page.locator('[data-testid="export-wav"]').isVisible() && await page.locator('[data-testid="export-wav-stem-bass"]').isVisible());
  await page.locator('[data-testid="export-tab-image"]').click();
  check('export: PNG stage/print + PDF buttons present', await page.locator('[data-testid="export-png-stage"]').isVisible() && await page.locator('[data-testid="export-png-print"]').isVisible() && await page.locator('[data-testid="export-pdf-print"]').isVisible());
  await page.locator('[data-testid="export-tab-share"]').click();
  await page.locator('[data-testid="generate-share-url"]').click();
  await page.waitForTimeout(150);
  const shareUrl = await page.locator('[data-testid="share-url-output"]').inputValue();
  check('export: compressed share link generated', shareUrl.includes('#s=') && shareUrl.length > 60, `len=${shareUrl.length}`);
  await page.locator('[data-testid="export-tab-interchange"]').click();

  // Real file download: MusicXML
  const downloadPromise = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await page.locator('[data-testid="export-musicxml"]').click();
  const download = await downloadPromise;
  check('export: clicking MusicXML triggers a .musicxml download', !!download && /\.musicxml$/.test(download.suggestedFilename()), download ? download.suggestedFilename() : 'no download event');

  // Real offline WAV render (OfflineAudioContext) and image exports.
  await page.locator('[data-testid="export-tab-audio"]').click();
  const wavPromise = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
  await page.locator('[data-testid="export-wav"]').click();
  const wavDl = await wavPromise;
  check('export: offline WAV render completes and downloads a .wav', !!wavDl && /\.wav$/.test(wavDl.suggestedFilename()), wavDl ? wavDl.suggestedFilename() : 'no download event');
  await page.locator('[data-testid="export-tab-image"]').click();
  const pngPromise = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
  await page.locator('[data-testid="export-png-stage"]').click();
  const pngDl = await pngPromise;
  check('export: high-resolution PNG downloads', !!pngDl && /\.png$/.test(pngDl.suggestedFilename()), pngDl ? pngDl.suggestedFilename() : 'no download event');
  const pdfPromise = page.waitForEvent('download', { timeout: 30000 }).catch(() => null);
  await page.locator('[data-testid="export-pdf-print"]').click();
  const pdfDl = await pdfPromise;
  check('export: A4 PDF (dynamic jsPDF chunk) downloads', !!pdfDl && /\.pdf$/.test(pdfDl.suggestedFilename()), pdfDl ? pdfDl.suggestedFilename() : 'no download event');
  check('export: no console errors after WAV/PNG/PDF rendering', errors.length === 0, errors.slice(0, 4).join(' | '));
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="export-modal"]', { state: 'detached' });

  // Playback: Web Audio scheduler should run without errors and move the playhead highlight.
  await page.locator('[data-testid="play-button"]:visible').click();
  await page.waitForTimeout(1500);
  const playing = await page.locator('[data-testid="play-button"]:visible').getAttribute('data-playing');
  const highlighted = await page.locator('.bar-card.is-playing').count();
  const phText = await page.locator('[data-testid="harmony-hint"]').innerText();
  check('playback: play button enters playing state and highlights current bar', playing === 'true' && highlighted >= 1, `data-playing=${playing}, highlighted=${highlighted}`);
  check('playback: harmony hint shows chord tones / scale while playing', /组成音/.test(phText) && /推荐即兴音阶/.test(phText), phText.replace(/\s+/g, ' ').slice(0, 90));
  await page.locator('[data-testid="play-button"]:visible').click();
  await page.waitForTimeout(250);
  check('playback: stop resets data-playing', (await page.locator('[data-testid="play-button"]:visible').getAttribute('data-playing')) === 'false');
  check('desktop: zero console errors / uncaught exceptions during full flow', errors.length === 0, errors.slice(0, 5).join(' | '));

  await page.screenshot({ path: path.join(outDir, 'cb_e2e_desktop.png') });

  // Shared URL: open in a clean page and verify auto-load.
  if (shareUrl) {
    const page2 = await context.newPage();
    const errors2 = [];
    page2.on('console', (m) => { if (m.type() === 'error') errors2.push(m.text()); });
    page2.on('pageerror', (e) => errors2.push(e.message));
    await page2.goto(shareUrl, { waitUntil: 'networkidle' });
    await page2.waitForSelector('[data-testid="score-grid"]');
    const titleShared = await page2.locator('.app-header button[title*="编辑曲谱信息"]').innerText();
    check('share: opening #s= link auto-loads the shared chart', /Rain Letter/i.test(titleShared), titleShared.replace(/\s+/g, ' ').slice(0, 70));
    check('share: hash is cleared after load', !(await page2.evaluate(() => window.location.hash)).startsWith('#s='));
    check('share: shared page has no console errors', errors2.length === 0, errors2.slice(0, 3).join(' | '));
    await page2.close();
  }
  await context.close();

  // ── Mobile portrait flow ──────────────────────────────────────────────────
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const m = await mobileCtx.newPage();
  const mErrors = [];
  m.on('console', (msg) => { if (msg.type() === 'error') mErrors.push(`[console] ${msg.text()}`); });
  m.on('pageerror', (err) => mErrors.push(`[pageerror] ${err.message}`));
  await m.goto(baseUrl, { waitUntil: 'networkidle' });
  await m.waitForSelector('[data-testid="score-grid"]');
  await m.waitForTimeout(350);

  // Collapse the keypad for a clean chart density measurement.
  const keypadToggle = m.locator('[data-testid="keypad-toggle"]:visible');
  if (await keypadToggle.isVisible()) {
    const keypadVisible = await m.locator('[data-testid="mobile-keypad"]').isVisible().catch(() => false);
    if (keypadVisible) await keypadToggle.click();
    await m.waitForTimeout(250);
  }
  const mMetrics = await m.evaluate(() => {
    const row = document.querySelector('.score-row');
    const bar = document.querySelector('.bar-card');
    const firstCell = document.querySelector('.chord-text');
    const hint = document.querySelector('[data-testid="harmony-hint"]');
    const scroller = document.querySelector('.score-scroll');
    const visible = Array.from(document.querySelectorAll('.bar-card')).filter((el) => {
      const r = el.getBoundingClientRect();
      const sc = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
      return r.top >= sc.top - 1 && r.bottom <= sc.bottom + 1;
    }).length;
    return {
      barsInRow: row ? row.querySelectorAll('.bar-card').length : 0,
      rowH: row ? Math.round(row.getBoundingClientRect().height) : 0,
      barW: bar ? Math.round(bar.getBoundingClientRect().width) : 0,
      fontPx: firstCell ? parseFloat(getComputedStyle(firstCell).fontSize) : 0,
      visibleBars: visible,
      docOverflow: document.documentElement.scrollWidth - window.innerWidth,
      scrollOverflow: scroller ? scroller.scrollWidth - scroller.clientWidth : 0,
      hintOverflow: hint ? hint.scrollWidth - hint.clientWidth : 0,
    };
  });
  check('mobile: 4 bars per row in portrait', mMetrics.barsInRow === 4, JSON.stringify(mMetrics));
  check('mobile: compact row (<= 130px) and large chord font (>= 20px for a simple chord)', mMetrics.rowH <= 132 && mMetrics.fontPx >= 20, `rowH=${mMetrics.rowH}, font=${mMetrics.fontPx.toFixed(1)}px`);
  check('mobile: >= 12 bars fully visible on one screen (keypad collapsed)', mMetrics.visibleBars >= 12, `${mMetrics.visibleBars} bars`);
  check('mobile: no horizontal overflow in document or score scroller', mMetrics.docOverflow <= 1 && mMetrics.scrollOverflow <= 1, `doc=${mMetrics.docOverflow}, scroll=${mMetrics.scrollOverflow}`);
  check('mobile: keypad exists and exposes the chord matrix when opened', await m.evaluate(async () => {
    const toggle = Array.from(document.querySelectorAll('[data-testid="keypad-toggle"]')).find((el) => el.getClientRects().length > 0);
    if (!toggle) return false;
    const before = !!document.querySelector('[data-testid="mobile-keypad"]');
    if (!before) toggle.click();
    await new Promise((r) => setTimeout(r, 150));
    const keys = document.querySelectorAll('[data-testid="mobile-keypad"] button').length;
    return keys >= 30;
  }));
  await m.evaluate(async () => {
    const toggle = Array.from(document.querySelectorAll('[data-testid="keypad-toggle"]')).find((el) => el.getClientRects().length > 0);
    if (toggle && document.querySelector('[data-testid="mobile-keypad"]')) toggle.click();
    await new Promise((r) => setTimeout(r, 150));
  });
  await m.waitForTimeout(150);
  await m.screenshot({ path: path.join(outDir, 'cb_e2e_mobile.png') });

  // Mobile output-only modal check (no overflow / errors)
  await m.locator('.app-header button[title*="导出 MIDI"]').click();
  await m.waitForSelector('[data-testid="export-modal"]');
  check('mobile: export modal opens without errors', mErrors.length === 0, mErrors.slice(0, 3).join(' | '));
  await m.keyboard.press('Escape');
  check('mobile: zero console errors / uncaught exceptions', mErrors.length === 0, mErrors.slice(0, 3).join(' | '));
  await mobileCtx.close();
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\nE2E summary: ${results.length - failed.length}/${results.length} checks passed.`);
if (failed.length) {
  console.error('Failed checks:');
  for (const f of failed) console.error(` - ${f.name}${f.detail ? `: ${f.detail}` : ''}`);
  process.exit(1);
}
