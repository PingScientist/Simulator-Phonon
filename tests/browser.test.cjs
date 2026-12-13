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

test('offline desktop links the theory diagram to the scattering guide, results, and both scans', async () => {
  await withOfflinePage({width: 1440, height: 1015}, async page => {
    const theoryWave = page.locator('#mode-wave');
    await page.waitForFunction(() => {
      const canvas = document.getElementById('mode-wave');
      const alpha = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      return alpha.some((value, index) => index % 4 === 3 && value > 0);
    });
    const singleMode = await theoryWave.evaluate(canvas => canvas.toDataURL());
    const singleSpectrum = await page.locator('#mode-spectrum').evaluate(canvas => canvas.toDataURL());
    await page.locator('#mode-pair').click();
    assert.match(await page.locator('#mode-caption').textContent(), /兩個相近波數/);
    assert.equal(await page.locator('#mode-single').getAttribute('aria-pressed'), 'false');
    await page.waitForFunction(image => document.getElementById('mode-spectrum').toDataURL() !== image, singleSpectrum);
    const pairSpectrum = await page.locator('#mode-spectrum').evaluate(canvas => canvas.toDataURL());
    await page.locator('[data-mode-index="2"]').click();
    assert.match(await page.locator('#defect-note').textContent(), /中央始終靜止/);
    assert.equal((await page.locator('#defect-plot').getAttribute('aria-label')).match(/1\.414/g).length, 3);
    await page.locator('[data-mode-index="3"]').click();
    assert.match(await page.locator('#defect-note').textContent(), /中央和兩側反向/);
    assert.equal(await page.locator('#direction-panel').isVisible(), false);
    await page.locator('#mode-packet').click();
    await page.waitForFunction(image => document.getElementById('mode-spectrum').toDataURL() !== image, pairSpectrum);
    assert.equal(await page.locator('#mode-packet').getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('#mode-caption').textContent(), /振幅包絡/);
    await page.waitForFunction(image => document.getElementById('mode-wave').toDataURL() !== image, singleMode);
    await page.locator('#mode-q').fill('1.25');
    assert.equal(await page.locator('#mode-omega').textContent(), (2 * Math.sin(1.25 / 2)).toFixed(3));
    assert.equal(await page.locator('#mode-group-speed').textContent(), Math.cos(1.25 / 2).toFixed(3));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const packetAtRest = await theoryWave.evaluate(canvas => canvas.toDataURL());
    await page.locator('#mode-play').click();
    assert.equal(await page.locator('#mode-play').getAttribute('aria-pressed'), 'true');
    await page.waitForFunction(image => document.getElementById('mode-wave').toDataURL() !== image, packetAtRest);
    await page.locator('#mode-apply').click();
    assert.equal(await page.locator('#wave-value').textContent(), '1.25');
    assert.equal(await page.locator('#mode-play').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'guide-start');
    await page.locator('#wave-number').fill('1.8');

    const clock = page.locator('#clock');
    await page.locator('#step').click();
    await page.waitForFunction(() => document.querySelector('#clock').value === 't/t₀ 8.0');
    await page.locator('#play').click();
    await page.waitForFunction(() => parseFloat(document.querySelector('#clock').value.split(' ').at(-1)) > 14);
    await page.locator('#play').click();
    const paused = await clock.textContent();
    assert.equal(await page.locator('#play').textContent(), '播放');
    await page.locator('#prediction').selectOption('same');
    await page.locator('#guide-impact').click();
    await page.locator('#guide-impact:not([disabled])').waitFor(longTimeout);
    assert.equal(await page.locator('#experiment').getAttribute('data-phase'), 'impact');
    assert.equal(await page.locator('[data-atom-view="defect"]').getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('#inspector-range').textContent(), /中央格點.*-5 到 5/);
    assert.equal(await page.locator('#guide-impact').getAttribute('aria-current'), 'step');
    assert.equal(await page.locator('#elastic-link').isVisible(), true);
    assert.match(await page.locator('#elastic-note').textContent(), /ka = ±1[.]80.*同頻/);
    const impactTime = await clock.textContent();
    await page.locator('#atom-step').click();
    await page.waitForFunction(time => document.querySelector('#clock').value !== time, impactTime);
    await page.locator('#atom-slow').click();
    assert.equal(await page.locator('#atom-slow').getAttribute('aria-pressed'), 'true');
    await page.locator('#atom-slow').click();
    assert.equal(await page.locator('#atom-slow').getAttribute('aria-pressed'), 'false');
    await page.locator('[data-atom-case="2"]').click();
    assert.equal(await page.locator('[data-atom-case="2"]').getAttribute('aria-pressed'), 'true');
    const painted = await page.locator('#atom-plot').evaluate(canvas => {
      const alpha = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      return alpha.some((value, index) => index % 4 === 3 && value > 0);
    });
    assert.equal(painted, true);
    await page.locator('#guide-result').click();
    await page.locator('#results[data-ready=true]').waitFor(longTimeout);
    assert.equal(await page.locator('#quality').getAttribute('data-passed'), 'true');
    await page.waitForFunction(() => document.activeElement.id === 'measure-heading');
    assert.notEqual(await clock.textContent(), paused);
    assert.match(await page.locator('#interpret-title').textContent(), /反射的能量相同/);
    assert.match(await page.locator('#interpret-prediction').textContent(), /你的預測.*相同/);
    assert.deepEqual(await page.locator('#energy-rows output').allTextContents(),
      ['0.00%', '100.00%', '36.43%', '63.57%', '36.43%', '63.57%']);
    assert.match(await page.locator('#direction-note').textContent(), /重雜質.*36\.36%.*36\.43%/);
    assert.match(await page.locator('#one-phonon').textContent(), /36\.37%.*63\.63%/);
    const heavySpectrum = await page.locator('#direction-plot').evaluate(canvas => canvas.toDataURL());
    await page.locator('[data-direction-case="0"]').click();
    assert.match(await page.locator('#direction-note').textContent(), /無雜質.*0\.00%/);
    assert.notEqual(await page.locator('#direction-plot').evaluate(canvas => canvas.toDataURL()), heavySpectrum);
    await page.locator('[data-direction-case="2"]').click();
    assert.match(await page.locator('#one-phonon').textContent(), /輕雜質.*36\.37%/);
    assert.equal(await page.locator('#arrival').isVisible(), false);

    const [control, heavy, light] = await values(page, 'results');
    assert.ok(control.R < 1e-5 && Math.abs(control.T - 1) < 1e-5 && control.phaseR === null);
    assert.ok(Math.abs(heavy.R - 0.36431) < 1e-4 && Math.abs(heavy.R - light.R) < 1e-5);
    assert.ok(Math.abs(heavy.T - 0.63569) < 1e-4 && Math.abs(heavy.T - light.T) < 1e-5);
    assert.ok(Math.abs(heavy.phaseT - 0.64739) < 1e-3 && Math.abs(light.phaseT + 0.64739) < 1e-3);
    assert.ok(Math.abs(heavy.phaseR - 2.21819) < 1e-3 && Math.abs(light.phaseR + 2.21819) < 1e-3);
    const [, heavyDelay, lightDelay] = await values(page, 'delays');
    assert.ok(Math.abs(heavyDelay.delayT - 0.7947) < 0.002 && Math.abs(lightDelay.delayT + 0.7947) < 0.002);

    await page.locator('#show-phase').click();
    assert.equal(await page.locator('#trace-reflect').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#trace-zoom').getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('#trace-location').textContent(), /左探針.*n = -80/);
    assert.equal(await page.locator('#phase-diagram').isVisible(), true);
    assert.match(await page.locator('#phase-vector-note').textContent(), /0[.]603 和 0[.]603/);
    await page.locator('#locate-probe').click();
    assert.equal(await page.locator('[data-atom-view="left"]').getAttribute('aria-pressed'), 'true');
    await page.locator('#show-arrival').click();
    assert.equal(await page.locator('#trace-flux').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#trace-envelope').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#trace-zoom').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#phase-diagram').isVisible(), false);
    assert.equal(await page.locator('#arrival').isVisible(), true);
    assert.deepEqual(await page.locator('[data-metric=group] output').allTextContents(), ['0.000', '+0.795', '−0.795']);
    assert.deepEqual(await page.locator('[data-metric=energy] output').allTextContents(), ['0.000', '+0.579', '−1.011']);

    await runScan(page, 'scan-mass');
    await exportCsv(page, 'phonon-mass-scan.csv', 21);
    const longWave = await runScan(page, 'scan-wave');
    const slopes = longWave.match(/斜率 ([\d.]+)，對 log δ 為 ([\d.]+)。/);
    assert.ok(slopes);
    for (const slope of slopes.slice(1).map(Number)) assert.ok(Math.abs(slope - 2) < 0.1);
    const csv = await exportCsv(page, 'phonon-wave-scan.csv', 27);
    assert.match(csv, /arrival_shift_t0/);
    assert.match(csv, /wave,frequency,0[.]18/);
    assert.match(csv, /wave,mass,0[.]24/);
    await page.locator('#weak-mass').click();
    assert.equal(await page.locator('#weak-mass').getAttribute('aria-pressed'), 'true');

    await page.locator('#mass-difference').fill('0');
    assert.match(await page.locator('#defect-note').textContent(), /質量差為零/);
    assert.equal(await page.locator('#direction-panel').isVisible(), false);
    assert.equal(await page.locator('#results').getAttribute('data-ready'), 'false');
    await finish(page);
    assert.ok((await values(page, 'results')).every(row => row.R < 1e-5 && row.phaseR === null));
    assert.match(await page.locator('#interpret-title').textContent(), /等質量晶格/);
    assert.match(await page.locator('#one-phonon').textContent(), / 0\.00%.*100\.00%/);
    await page.locator('#guide-start').click();
    assert.equal(await page.locator('#results').getAttribute('data-ready'), 'false');
  });
});

test('375 px offline view runs changed settings and resets without horizontal overflow', async () => {
  await withOfflinePage({width: 375, height: 812}, async page => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    // A temporarily collapsed canvas during a resize must recover on the next layout.
    await page.locator('#atom-plot').evaluate(canvas => { canvas.style.display = 'none'; });
    await page.waitForFunction(() => document.getElementById('atom-plot').width === 0);
    await page.locator('#atom-plot').evaluate(canvas => { canvas.style.display = ''; });
    await page.waitForFunction(() => document.getElementById('atom-plot').width > 200);
    await page.locator('#mode-packet').click();
    assert.equal(await page.locator('#mode-packet').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await page.locator('#mode-q').fill('2.45');
    await page.locator('#mode-apply').click();
    assert.equal(await page.locator('#wave-value').textContent(), '2.45');
    assert.equal(await page.evaluate(() => {
      return ['#guide-impact', '#stage-next'].every(id => {
        const bounds = document.querySelector(id).getBoundingClientRect();
        return bounds.top >= 0 && bounds.bottom <= innerHeight;
      });
    }), true);
    await page.locator('#stage-next').click();
    await page.locator('#stage-next:not([disabled])').waitFor(longTimeout);
    assert.equal(await page.locator('#experiment').getAttribute('data-phase'), 'impact');
    await page.locator('#mass-difference').fill('0.9');
    assert.match(await page.locator('#defect-plot').getAttribute('aria-label'), /輕雜質.*0\.975/);
    await page.locator('.advanced summary').click();
    await page.locator('#bandwidth').fill('0.085');
    assert.equal(await page.locator('#bandwidth-value').textContent(), '0.085');
    await finish(page);
    await page.locator('#direction-panel summary').click();
    assert.match(await page.locator('#one-phonon').textContent(), /2\.45/);
    assert.match(await page.locator('#interpret-phase').textContent(), /左探針.*波峰/);
    assert.match(await page.locator('#interpret-delay').textContent(), /\+1[.]596.*−5[.]242.*正負不同/);
    await page.locator('#show-arrival').click();
    assert.equal(await page.locator('[data-metric=energy] output').nth(1).textContent(), '−5.242');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await page.locator('#reset').click();
    assert.equal(await page.locator('#results').getAttribute('data-ready'), 'false');
  });
});

test('offline quantum lesson distinguishes number statistics, state preparation and one-phonon packets', async () => {
  await withOfflinePage({width: 1280, height: 900}, async page => {
    const text = id => page.locator('#' + id).textContent();
    const click = selector => page.locator(selector).click();
    await click('#level-down');
    assert.equal(await page.locator('#level-down').isDisabled(), true);
    assert.match(await text('level-energy'), /N = 0.*0\.5 ℏω/);
    await click('[data-count="1"]');
    assert.match(await text('number-record'), /最近一次 0 個/);
    for (let i = 1; i <= 4; i++) await click('#level-up');
    assert.equal(await page.locator('#level-up').isDisabled(), true);
    await click('[data-count="100"]');
    assert.match(await text('number-record'), /平均 4\.000/);
    await click('[data-state="half"]');
    assert.equal(await page.locator('#count-clear').isDisabled(), true);
    assert.equal(await page.locator('#level-control').isVisible(), false);
    await click('[data-count="1000"]');
    assert.match(await text('number-record'), /最近一次 [01] 個.*1,000 次/);
    assert.match(await text('number-bins'), /50\.00%.*50\.00%.*2 個，機率 0\.00%，測得 0 次/);
    await click('[data-state="coherent"]');
    assert.match(await text('number-bins'), /36\.79%.*36\.79%.*18\.39%/);
    await click('[data-count="1000"]');
    await click('#count-clear');
    assert.equal(await page.locator('#count-clear').isDisabled(), true);
    await click('[data-next="source"]');
    for (const ket of ['|g⟩|0⟩|g⟩', '|e⟩|0⟩|g⟩', '|g⟩|1ψ⟩|g⟩', '|g⟩|0⟩|e⟩']) {
      assert.equal((await text('prep-ket')).replace(/\s/g, ''), ket);
      await click('#prep-step');
    }
    await click('[data-next="packet"]');
    const canvas = page.locator('#packet-plot');
    const initial = await canvas.evaluate(node => node.toDataURL());
    await page.locator('#packet-width').fill('0.22');
    assert.notEqual(await canvas.evaluate(node => node.toDataURL()), initial);
    assert.match(await text('packet-readout'), /總聲子數 1/);
    await click('#packet-play');
    await page.waitForFunction(() => Number(document.querySelector('#packet-time').value) > 1);
    await click('[data-lesson="number"]');
    assert.equal(await page.locator('#packet-play').getAttribute('aria-pressed'), 'false');
    await click('[data-lesson="packet"]');
    await click('#packet-rewind');
    assert.equal(await page.locator('#packet-time').inputValue(), '0');
  });
});

test('single-phonon counter links the three views and isolates trials by input and crystal', async () => {
  await withOfflinePage({width: 375, height: 812}, async page => {
    const choose = (key, value) => page.locator('[data-' + key + '="' + value + '"]').click();
    const text = id => page.locator('#' + id).textContent();
    const count = async side => Number((await text(side + '-count')).replaceAll(',', ''));
    const expectCount = async n => assert.equal(await count('left') + await count('right'), n);
    const noOverflow = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    for (const view of ['number', 'packet', 'source']) {
      await choose('lesson', view);
      await noOverflow();
    }
    assert.deepEqual(await page.locator('.ratios strong').allTextContents(), ['36.43%', '36.37%', '36.39%']);
    await expectCount(0);
    let total = 0;
    for (const n of [1, 10, 100, 1000, 10000]) {
      await choose('shots', n);
      total += n;
      await expectCount(total);
      assert.equal(await page.locator('.receiver.lit').count(), 1);
      if (n === 1) {
        assert.ok(['100.00%', '0.00%'].includes(await text('counter-r')));
        assert.equal(await page.locator('#click-history span:not(:empty)').count(), 1);
      }
    }
    assert.equal(await page.locator('#click-history span:not(:empty)').count(), 24);
    await noOverflow();
    await choose('observe', 'modes');
    assert.match(await text('modes-explain'), /正交/);
    await noOverflow();
    await choose('observe', 'space');
    await page.locator('#counter-finish').click();
    await page.locator('#results[data-ready=true]').waitFor(longTimeout);
    assert.match(await text('counter-energy'), /36\.43%/);
    await choose('observe', 'clicks');
    await expectCount(total);
    await choose('input-law', 'single');
    await expectCount(0);
    assert.match(await text('counter-outcome'), /36\.37%/);
    await choose('shots', 1);
    await choose('counter-case', 0);
    await expectCount(0);
    await choose('shots', 10000);
    assert.equal(await count('right'), 10000);
    assert.equal(await text('counter-sigma'), '0.00');
    await page.locator('#counter-clear').click();
    assert.equal(await page.locator('.receiver.lit').count(), 0);
    await expectCount(0);
    await choose('counter-case', 2);
    await choose('shots', 10);
    await page.locator('#counter-tune summary').click();
    await page.locator('#counter-wave-number').fill('2.4');
    await expectCount(0);
    assert.equal(await page.locator('#wave-number').inputValue(), '2.4');
    assert.equal(await page.locator('#results').getAttribute('data-ready'), 'false');
    await page.locator('#counter-bandwidth').fill('0.085');
    await page.locator('#mass-difference').fill('0');
    assert.equal(await page.locator('#counter-mass-difference').inputValue(), '0');
    assert.deepEqual(await page.locator('.ratios strong').allTextContents(), ['0.00%', '0.00%', '0.00%']);
    await choose('input-law', 'packet');
    await choose('shots', 100);
    assert.equal(await count('right'), 100);
    await noOverflow();
    await page.setViewportSize({width: 1280, height: 820});
    await page.locator('#guide-result').click();
    await page.locator('#results[data-ready=true]').waitFor(longTimeout);
    await choose('direction-case', 1);
    await page.locator('#to-counter').click();
    assert.equal(await page.locator('[data-counter-case="1"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('[data-input-law="single"]').getAttribute('aria-pressed'), 'true');
    await expectCount(0);
    await noOverflow();
  });
});
