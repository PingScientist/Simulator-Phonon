'use strict';

const {mkdirSync, readFileSync, writeFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const htmlPath = path.join(__dirname, '../index.html');
const script = readFileSync(htmlPath, 'utf8').match(/<script id="physics">([\s\S]*?)<\/script>/);
if (!script) throw new Error('Physics script missing from index.html');
const physics = vm.runInNewContext(script[1] + '\nPhonon', {}, {filename: htmlPath});
const output = path.resolve(process.argv[2] ?? path.join(__dirname, 'latex/data'));
mkdirSync(output, {recursive: true});

function simulate(parameters, options) {
  const run = physics.createRun(parameters, options);
  run.advance(run.config.stopStep);
  return {run, rows: physics.measure(run)};
}

function writeCsv(name, header, rows) {
  const lines = [header, ...rows.map(row => row.join(','))];
  writeFileSync(path.join(output, name + '.csv'), lines.join('\n') + '\n');
}

function logSlope(points) {
  const logs = points.map(([x, y]) => [Math.log(x), Math.log(y)]);
  const meanX = logs.reduce((sum, [x]) => sum + x, 0) / logs.length;
  const meanY = logs.reduce((sum, [, y]) => sum + y, 0) / logs.length;
  const covariance = logs.reduce((sum, [x, y]) => sum + (x - meanX) * (y - meanY), 0);
  const variance = logs.reduce((sum, [x]) => sum + (x - meanX) ** 2, 0);
  return covariance / variance;
}

const nominal = {q0: 1.8, width: 0.045, delta: 0.6};
const {run, rows} = simulate(nominal);
const [control, heavy, light] = rows;
const refined = simulate(nominal, {stepScale: 0.5, extraSites: 200});
const broadband = simulate({q0: 2.45, width: 0.085, delta: 0.9}).rows;
const scan = [control];
for (const delta of [0.15, 0.30, 0.45, 0.60, 0.75, 0.90]) {
  const result = delta === nominal.delta ? rows : simulate({...nominal, delta}).rows;
  scan.push(result[1], result[2]);
}
scan.sort((a, b) => a.eta - b.eta);
writeCsv('mass-scan', 'eta,R,T,RTheory,TTheory',
  scan.map(({eta, R, T, theory}) => [eta, R, T, theory.R, theory.T]));
writeCsv('mass-theory', 'eta,R,T', Array.from({length: 121}, (_, i) => {
  const eta = (i - 60) * 0.015;
  const R = physics.weightedReflectance(run.modes, eta);
  return [eta, R, 1 - R];
}));

const {launch, probe, groupVelocity} = run.config;
const referenceTime = (launch + probe) / groupVelocity;
const [referenceSystem, heavySystem, lightSystem] = run.systems;
const reflection = run.times.flatMap((time, i) => {
  const offset = time - referenceTime;
  if (Math.abs(offset) > 12.24) return [];
  return [[offset, heavySystem.left[i] - referenceSystem.left[i],
    lightSystem.left[i] - referenceSystem.left[i]]];
});
writeCsv('reflection', 'time,heavy,light', reflection);

const longWave = {q0: 0.24, width: 0.018, delta: 0.6};
const frequencyScan = [0.18, 0.24, 0.31, 0.40].map(q0 => ({axis: 'frequency', ...longWave, q0}));
const contrastScan = [0.16, 0.25, 0.40, 0.65, 0.82].map(delta => ({axis: 'mass', ...longWave, delta}));
const longWaveRows = [...frequencyScan, ...contrastScan].map(({axis, ...parameters}) => {
  const [, heavy, light] = simulate(parameters).rows;
  return [axis, parameters.q0, physics.omega(parameters.q0), parameters.delta, heavy.R, light.R];
});
writeCsv('long-wave', 'scan,q,omega,delta,RHeavy,RLight', longWaveRows);
const slopeData = axis => longWaveRows.filter(row => row[0] === axis)
  .map(([, , omega, delta, rHeavy, rLight]) => [
    axis === 'frequency' ? omega : delta, (rHeavy + rLight) / 2,
  ]);

const percent = ratio => (ratio * 100).toFixed(3);
const signed = value => value === 0 ? '0.000' : (value > 0 ? '+' : '') + value.toFixed(3);
const max = (rows, read) => Math.max(...rows.map(read));
const numbers = {
  ControlLeakage: (control.R * 1e8).toFixed(1),
  TheoreticalR: percent(heavy.theory.R),
  TheoreticalT: percent(heavy.theory.T),
  TheoreticalPhiR: heavy.theory.phaseR.toFixed(3),
  TheoreticalPhiT: heavy.theory.phaseT.toFixed(3),
  TheoreticalDelay: heavy.theory.delay.toFixed(3),
  ScanEnergyError: (max(scan, row =>
    Math.max(Math.abs(row.R - row.theory.R), Math.abs(row.T - row.theory.T))) * 100).toFixed(5),
  SlopeFrequency: logSlope(slopeData('frequency')).toFixed(3),
  SlopeMass: logSlope(slopeData('mass')).toFixed(3),
  OriginalDrift: (max(rows, row => row.maxDrift) * 100).toFixed(5),
  RefinedDrift: (max(refined.rows, row => row.maxDrift) * 100).toFixed(5),
  StepSize: run.config.dt.toFixed(2),
  Sites: 2 * run.config.half + 1,
  RefinedSites: 2 * refined.run.config.half + 1,
  RefinedStepSize: refined.run.config.dt.toFixed(2),
  ReflectanceChange: (Math.abs(refined.rows[1].R - heavy.R) * 100).toFixed(6),
  WideHeavyDelay: signed(broadband[1].delayT),
  WideHeavyArrival: signed(broadband[1].arrivalShift),
};
const table = rows.map((row, i) => [
  ['無雜質', '重雜質', '輕雜質'][i],
  '$' + (row.eta > 0 ? '+' : '') + row.eta.toFixed(2) + '$',
  percent(row.R), percent(row.T),
  row.phaseR === null ? '---' : '$' + signed(row.phaseR) + '$',
  ...[row.phaseT, row.delayT, row.arrivalShift].map(value => '$' + signed(value) + '$'),
].join(' & ') + ' \\\\');
const macros = Object.entries(numbers).map(([name, value]) =>
  '\\newcommand{\\' + name + '}{' + value + '}');
writeFileSync(path.join(output, 'results.tex'), [
  '% Generated by node reports/collect.cjs from the physics script in index.html.',
  ...macros,
  '\\newcommand{\\MeasuredRows}{%',
  ...table,
  '}',
  '',
].join('\n'));
