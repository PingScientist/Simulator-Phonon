'use strict';

const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const path = require('node:path');
const {test} = require('node:test');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const entry = pathToFileURL(path.join(__dirname, '../index.html')).href;
const probe = 'https://phonon-offline-test.invalid/';
const longTimeout = {timeout: 60000};

async function withOfflinePage(viewport, check) {
  const browser = await chromium.launch({headless: true});
  try {
    const context = await browser.newContext({offline: true, viewport, acceptDownloads: true});
    await context.route(/^https?:/i, route => route.abort('internetdisconnected'));
    const requests = [];
    const errors = [];
    context.on('request', request => {
      const url = request.url();
      if (/^https?:/i.test(url) && url !== probe) requests.push(url);
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(entry, {waitUntil: 'load'});
    const canFetch = await page.evaluate(async url => {
      try {
        await fetch(url, {mode: 'no-cors'});
        return true;
      } catch {
        return false;
      }
    }, probe);
    assert.equal(canFetch, false);
    await page.waitForFunction(() => {
      const canvas = document.getElementById('lattice-plot');
      return canvas.width > 250 && canvas.getContext('2d')
        .getImageData(0, 0, canvas.width, canvas.height).data.some((value, index) => index % 4 === 3 && value > 0);
    });
    await check(page);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
  } finally {
    await browser.close();
  }
}

async function finish(page) {
  await page.locator('#finish').click();
  await page.locator('#results[data-ready=true]').waitFor(longTimeout);
  const quality = page.locator('#quality');
  assert.equal(await quality.getAttribute('data-passed'), 'true', await quality.textContent());
}

function values(page, table) {
  return page.locator('#' + table + ' tbody tr').evaluateAll(rows => rows.map(row =>
    Object.fromEntries([...row.querySelectorAll('[data-key]')].map(cell => [
      cell.dataset.key, cell.dataset.value === undefined ? null : Number(cell.dataset.value),
    ]))));
}

async function runScan(page, id) {
  await page.locator('#' + id).click();
  await page.waitForFunction(() => document.querySelector('#scan-status').textContent.startsWith('掃描完成'),
    undefined, longTimeout);
  const status = await page.locator('#scan-status').textContent();
  assert.match(status, /^掃描完成。/);
  return status;
}

async function exportCsv(page, filename, rows) {
  const downloadReady = page.waitForEvent('download');
  await page.locator('#export').click();
  const download = await downloadReady;
  assert.equal(download.suggestedFilename(), filename);
  const csv = await readFile(await download.path(), 'utf8');
  assert.equal(csv.trim().split(/\r?\n/).length, rows + 1);
  assert.match(csv, /phi_t_rad/);
  return csv;
}

test('desktop file opens offline and runs scattering, both scans, and CSV export', async () => {
  await withOfflinePage({width: 1440, height: 1015}, async page => {
    const clock = page.locator('#clock');
    await page.locator('#step').click();
    await page.waitForFunction(() => document.querySelector('#clock').value === 't/t₀ 8.0');
    await page.locator('#play').click();
    await page.waitForFunction(() => parseFloat(document.querySelector('#clock').value.split(' ').at(-1)) > 14);
    await page.locator('#play').click();
    const paused = await clock.textContent();
    assert.equal(await page.locator('#play').textContent(), '播放');
    await finish(page);
    assert.notEqual(await clock.textContent(), paused);

    const [control, heavy, light] = await values(page, 'results');
    assert.ok(control.R < 1e-5 && Math.abs(control.T - 1) < 1e-5 && control.phaseR === null);
    assert.ok(Math.abs(heavy.R - 0.36431) < 1e-4 && Math.abs(heavy.R - light.R) < 1e-5);
    assert.ok(Math.abs(heavy.T - 0.63569) < 1e-4 && Math.abs(heavy.T - light.T) < 1e-5);
    assert.ok(Math.abs(heavy.phaseT - 0.64739) < 1e-3 && Math.abs(light.phaseT + 0.64739) < 1e-3);
    assert.ok(Math.abs(heavy.phaseR - 2.21819) < 1e-3 && Math.abs(light.phaseR + 2.21819) < 1e-3);
    const [, heavyDelay, lightDelay] = await values(page, 'delays');
    assert.ok(Math.abs(heavyDelay.delayT - 0.7947) < 0.002 && Math.abs(lightDelay.delayT + 0.7947) < 0.002);

    for (const display of ['trace-reflect', 'trace-zoom', 'trace-envelope']) {
      const button = page.locator('#' + display);
      await button.click();
      assert.equal(await button.getAttribute('aria-pressed'), 'true');
    }

    await runScan(page, 'scan-mass');
    await exportCsv(page, 'phonon-mass-scan.csv', 21);
    const longWave = await runScan(page, 'scan-wave');
    const slopes = longWave.match(/斜率 ([\d.]+)，對 log δ 為 ([\d.]+)。/);
    assert.ok(slopes);
    for (const slope of slopes.slice(1).map(Number)) assert.ok(Math.abs(slope - 2) < 0.1);
    const csv = await exportCsv(page, 'phonon-wave-scan.csv', 27);
    assert.match(csv, /wave,frequency,0[.]18/);
    assert.match(csv, /wave,mass,0[.]24/);
    await page.locator('#weak-mass').click();
    assert.equal(await page.locator('#weak-mass').getAttribute('aria-pressed'), 'true');

    await page.locator('#mass-difference').fill('0');
    assert.equal(await page.locator('#results').getAttribute('data-ready'), 'false');
    await finish(page);
    assert.ok((await values(page, 'results')).every(row => row.R < 1e-5 && row.phaseR === null));
  });
});

test('375 px offline view runs changed settings and resets without horizontal overflow', async () => {
  await withOfflinePage({width: 375, height: 812}, async page => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await page.locator('#wave-number').fill('2.25');
    assert.equal(await page.locator('#wave-value').textContent(), '2.25');
    await page.locator('.advanced summary').click();
    await page.locator('#bandwidth').fill('0.069');
    assert.equal(await page.locator('#bandwidth-value').textContent(), '0.069');
    await finish(page);
    await page.locator('#reset').click();
    assert.equal(await page.locator('#results').getAttribute('data-ready'), 'false');
  });
});
