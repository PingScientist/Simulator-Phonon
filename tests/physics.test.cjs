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

test('all three short-chain modes satisfy the mass-weighted eigenproblem', () => {
  for (const mass of [.1, .4, 1, 1.6, 1.9]) {
    const masses = [1, mass, 1];
    const modes = [1, 2, 3].map(index => physics.shortChainMode(mass, index));
    assert.ok(modes[0].frequency < modes[1].frequency && modes[1].frequency < modes[2].frequency);
    close(modes[1].frequency, Math.SQRT2, 1e-14);
    assert.equal(modes[1].shape[1], 0);
    modes.forEach(({frequency, shape}, j) => {
      close(Math.max(...shape.map(Math.abs)), 1, 1e-14);
      shape.forEach((x, n) => {
        const force = 2 * x - (shape[n - 1] ?? 0) - (shape[n + 1] ?? 0);
        close(force, frequency ** 2 * masses[n] * x, 1e-13);
      });
      for (const other of modes.slice(0, j)) {
        close(shape.reduce((sum, x, n) => sum + x * masses[n] * other.shape[n], 0), 0, 1e-13);
      }
    });
  }
});

test('the velocity distinguishes opposite waves with identical displacement', () => {
  const q = Math.PI / 4;
  const position = Float64Array.from({length: 64}, (_, n) => Math.cos(q * n));
  const velocity = position.map((_, n) => physics.omega(q) * Math.sin(q * n));
  const forward = physics.travelingEnergy({position, velocity}, q);
  const backward = physics.travelingEnergy({position, velocity: velocity.map(x => -x)}, q);
  const released = physics.travelingEnergy({position, velocity: new Float64Array(64)}, q);
  close(forward.left, 0, 1e-20);
  close(backward.right, 0, 1e-20);
  close(backward.left, forward.right, 1e-10);
  close(released.left, forward.right / 4, 1e-10);
  close(released.right, released.left, 1e-10);
  assert.ok(forward.right > 0);
});

test('outgoing directional spectra match single-frequency scattering and packet energy', () => {
  const run = physics.createRun(nominal);
  run.advance(run.config.stopStep);
  const spectra = physics.directionSpectra(run);
  const measured = physics.measure(run);
  const total = fn => spectra.reduce((sum, point) => sum + fn(point), 0);
  const incident = total(p => p.incident.right);
  assert.ok(total(p => p.incident.left) < 1e-12 * incident);
  for (const [i, row] of measured.entries()) {
    for (const sample of spectra.filter(p => Math.abs(p.q - nominal.q0) <= nominal.width + 1e-10)) {
      const {R, T} = physics.analytic(sample.q, row.eta);
      close(sample.outgoing[i].left / sample.incident.right, R, .001);
      close(sample.outgoing[i].right / sample.incident.right, T, .001);
    }
    close(total(p => p.outgoing[i].left) / incident, row.R, .001);
    close(total(p => p.outgoing[i].right) / incident, row.T, .001);
  }
});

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

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

test('number measurement preserves integer outcomes, Poisson tail and ensemble means', () => {
  for (let n = 0; n <= 4; n++) {
    const fock = physics.numberLaw('fock', n);
    assert.equal(fock.mean, n);
    assert.equal(fock.bins[n], 1);
    assert.equal(fock.sample(), n);
  }
  for (const [kind, mean] of [['half', .5], ['coherent', 1]]) {
    const law = physics.numberLaw(kind);
    const random = seeded(234);
    const counts = [0, 0, 0, 0, 0, 0];
    let sum = 0;
    for (let i = 0; i < 50000; i++) {
      const n = law.sample(random);
      assert.ok(Number.isInteger(n) && n >= 0);
      if (kind === 'half') assert.ok(n <= 1);
      sum += n;
      counts[Math.min(n, 5)]++;
    }
    close(sum / 50000, mean, .012);
    close(law.bins.reduce((s, p) => s + p, 0), 1, 1e-14);
    law.bins.forEach((p, i) => close(counts[i] / 50000, p, .008));
    if (kind === 'coherent') {
      close(law.bins[2], .5 / Math.E, 1e-14);
      assert.ok(law.sample(() => .99999) > 5);
    }
  }
});

test('one excitation remains normalized in both the mode and local packet bases', () => {
  for (const [q, width] of [[.45, .08], [1.8, .16], [2.45, .22]]) {
    for (const t of [0, 46 / Math.cos(q / 2)]) {
      const {sites, modes, energy} = physics.packetProfile(q, width, t);
      close(sites.reduce((s, x) => s + x.probability, 0), 1, 1e-12);
      close(modes.reduce((s, x) => s + x.p, 0), 1, 1e-12);
      close(energy, modes.reduce((s, x) => s + x.p * physics.omega(x.q), 0), 1e-12);
      const center = sites.reduce((s, x) => s + x.n * x.probability, 0);
      close(center, t === 0 ? -23 : 23, 1);
    }
  }
});

test('scatter probabilities distinguish center, number and energy weights', () => {
  const modes = [1, 2].map(q => ({q, frequency: physics.omega(q), amplitude: 1}));
  const R = q => physics.analytic(q, .6).R;
  const law = physics.scatteringLaw(modes, 1.5, .6);
  close(law.single, R(1.5), 1e-14);
  close(law.packet, (R(1) + R(2)) / 2, 1e-14);
  assert.ok(law.classical > law.packet && law.packet !== law.single);
  const run = physics.createRun(nominal);
  const heavy = physics.scatteringLaw(run.modes, run.q0, .6);
  close(heavy.packet, physics.scatteringLaw(run.modes, run.q0, -.6).packet, 1e-14);
  close(heavy.channels.reduce((s, c) => s + c.left + c.right, 0), 1, 1e-12);
  close(heavy.single, .363738, 1e-6);
  close(heavy.classical, .36431, .00001);
  assert.equal(physics.scatteringLaw(run.modes, run.q0, 0).packet, 0);
});

test('one detector per trial, independent batches, binomial uncertainty and bounded trace', () => {
  for (const p of [0, .363738, 1]) {
    const run = physics.detectorRun(p);
    const random = seeded(123);
    assert.equal(run.snapshot().rate, null);
    let total = 0;
    for (const n of [1, 10, 100, 1000, 10000, 50000]) {
      run.emit(n, random);
      total += n;
      const stats = run.snapshot();
      assert.equal(stats.left + stats.right, total);
      assert.equal(stats.total, total);
      close(stats.sigma, Math.sqrt(p * (1 - p) / total), 1e-15);
      assert.equal(run.recent.length, Math.min(24, total));
    }
    close(run.snapshot().rate, p, p === 0 || p === 1 ? 0 : .01);
    assert.ok(run.history.length < 300);
  }
});
