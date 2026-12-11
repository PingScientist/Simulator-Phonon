'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

const html = readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const script = html.match(/<script id="physics">([\s\S]*?)<\/script>/);
assert.ok(script, 'index.html must contain the physics script used by the simulator.');
const physics = vm.runInNewContext(script[1] + '\nPhonon', {}, {filename: 'index.html#physics'});
const nominal = {q0: 1.8, width: 0.045, delta: 0.6};

function simulate(parameters = nominal, options) {
  const run = physics.createRun(parameters, options);
  run.advance(run.config.stopStep);
  assert.equal(run.done, true);
  return physics.measure(run);
}

function close(actual, expected, tolerance) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    'Expected ' + actual + ' to be within ' + tolerance + ' of ' + expected);
}

function checkEnergy(rows) {
  for (const row of rows) {
    assert.ok(row.maxDrift < 1e-3, 'Total-energy drift exceeds 0.1%.');
    assert.ok(row.maxEdge < 5e-4, 'Too much energy reached the ends of the chain.');
    assert.ok(row.near < 2e-3, 'The packets have not separated from the central region.');
    close(row.R + row.T, 1, 3e-3);
    close(row.R, row.theory.R, 1e-4);
    close(row.T, row.theory.T, 1e-4);
  }
}

test('plane-wave amplitudes give the expected energy and phase at q = pi/2', () => {
  const heavy = physics.analytic(Math.PI / 2, 0.5);
  const light = physics.analytic(Math.PI / 2, -0.5);
  const phase = Math.atan(0.5);
  for (const row of [heavy, light]) {
    close(row.R, 0.2, 1e-12);
    close(row.T, 0.8, 1e-12);
  }
  close(heavy.phaseT, phase, 1e-12);
  close(light.phaseT, -phase, 1e-12);
  close(heavy.phaseR, Math.PI / 2 + phase, 1e-12);
  close(light.phaseR, -Math.PI / 2 - phase, 1e-12);
  close(heavy.delay, 2 * Math.SQRT2 / 5, 1e-12);
  close(light.delay, -2 * Math.SQRT2 / 5, 1e-12);
});

let nominalResult;
test('the default triplet agrees with analytic energy, phase and delay', () => {
  nominalResult = simulate();
  const [control, heavy, light] = nominalResult;
  checkEnergy(nominalResult);
  assert.equal(control.phaseR, null);
  assert.equal(control.delayR, null);
  close(control.R, 0, 1e-5);
  close(control.T, 1, 1e-5);
  close(control.arrivalShift, 0, 1e-12);
  close(heavy.R, 0.3643103, 1e-5);
  close(heavy.T, 0.6356897, 1e-5);
  close(heavy.R, light.R, 1e-6);
  close(heavy.T, light.T, 1e-6);
  for (const row of [heavy, light]) {
    close(physics.wrapPhase(row.phaseR - row.theory.phaseR), 0, 0.05);
    close(physics.wrapPhase(row.phaseT - row.theory.phaseT), 0, 0.05);
    close(row.delayR, row.theory.delay, 0.10);
    close(row.delayT, row.theory.delay, 0.10);
  }
  assert.ok(heavy.phaseT > 0 && light.phaseT < 0);
  assert.ok(heavy.delayT > 0 && light.delayT < 0);
  close(heavy.arrivalShift, 0.579, 0.003);
  close(light.arrivalShift, -1.011, 0.003);
  close(heavy.amplitudeR, light.amplitudeR, 1e-7);
  close(heavy.amplitudeR ** 2, physics.analytic(nominal.q0, nominal.delta).R, 1e-5);
  for (const row of nominalResult) close(row.probeTransmission, row.T, 0.001);
});

test('halving the time step and extending the chain preserve the observables', () => {
  const nominalRows = nominalResult ?? simulate();
  const refined = simulate(nominal, {stepScale: 0.5, extraSites: 200});
  checkEnergy(refined);
  for (const index of [1, 2]) {
    const expected = nominalRows[index];
    const actual = refined[index];
    close(actual.R, expected.R, 1e-5);
    close(actual.T, expected.T, 1e-5);
    close(physics.wrapPhase(actual.phaseR - expected.phaseR), 0, 1e-3);
    close(actual.delayT, expected.delayT, 1e-3);
    assert.ok(actual.maxDrift < expected.maxDrift / 2);
  }
});

test('changing frequency and mass contrast at long wavelengths gives slopes near two', () => {
  const base = {q0: 0.24, width: 0.018, delta: 0.6};
  const configurations = [
    {...base, q0: 0.18},
    {...base, q0: 0.4},
    {...base, delta: 0.16},
    {...base, delta: 0.82},
  ];
  const reflected = configurations.map(parameters => {
    const rows = simulate(parameters);
    checkEnergy(rows);
    return rows[1].R;
  });
  const slopeFrequency = Math.log(reflected[1] / reflected[0])
    / Math.log(physics.omega(0.4) / physics.omega(0.18));
  const slopeMass = Math.log(reflected[3] / reflected[2]) / Math.log(0.82 / 0.16);
  close(slopeFrequency, 2, 0.1);
  close(slopeMass, 2, 0.1);
});

test('broadband energy passage differs from group delay and weak reflection hides its phase', () => {
  const strong = simulate({q0: 2.45, width: 0.085, delta: 0.9});
  checkEnergy(strong);
  assert.ok(strong[1].R > 0.8 && strong[2].R > 0.8);
  close(strong[1].delayT, 1.596, 0.003);
  close(strong[1].arrivalShift, -5.242, 0.01);
  close(strong[2].arrivalShift, -8.418, 0.01);
  for (const row of strong) close(row.probeTransmission, row.T, 0.001);
  const weak = simulate({q0: 0.45, width: 0.025, delta: 0.01});
  checkEnergy(weak);
  assert.ok(weak[1].R > 0 && weak[1].R < 2e-5);
  for (const index of [1, 2]) {
    assert.equal(weak[index].phaseR, null);
    assert.equal(weak[index].delayR, null);
  }
});
