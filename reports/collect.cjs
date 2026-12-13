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
// Keep the monoenergetic probability and the two different packet weights separate.
const law = physics.scatteringLaw(run.modes, run.q0, heavy.eta);
const packetTransmission = law.channels.reduce((sum, channel) => sum + channel.right, 0);
if (Math.abs(law.classical - heavy.theory.R) > 1e-12 ||
    Math.abs(law.packet + packetTransmission - 1) > 1e-12) {
  throw new Error('Inconsistent wave packet normalization');
}
const detectorTrials = 10000; // Recorded run in docs/single-phonon.png
const refined = simulate(nominal, {stepScale: 0.5, extraSites: 200});
const [, wideHeavy, wideLight] = simulate({q0: 2.45, width: 0.085, delta: 0.9}).rows;
const scan = [control];
const reflectionDifferences = [];
const phaseGap = (heavy, light) => Math.abs(physics.wrapPhase(heavy.phaseR - light.phaseR));
const scanPhaseGaps = [];
for (const delta of [0.15, 0.30, 0.45, 0.60, 0.75, 0.90]) {
  const [, heavy, light] = delta === nominal.delta ? rows : simulate({...nominal, delta}).rows;
  scan.push(heavy, light);
  reflectionDifferences.push(Math.abs(heavy.R - light.R));
  scanPhaseGaps.push(phaseGap(heavy, light));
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
const probeWindow = run.times.flatMap((time, i) => {
  const offset = time - referenceTime;
  if (Math.abs(offset) > 12.24) return [];
  return [[offset, i]];
});
writeCsv('reflection', 'time,heavy,light', probeWindow.map(([offset, i]) => [
  offset, heavySystem.left[i] - referenceSystem.left[i], lightSystem.left[i] - referenceSystem.left[i],
]));
writeCsv('transmission', 'time,control,heavy,light', probeWindow.map(([offset, i]) => [
  offset, referenceSystem.right[i], heavySystem.right[i], lightSystem.right[i],
]));

const longWave = {q0: 0.24, width: 0.018, delta: 0.6};
const frequencyScan = [0.18, 0.24, 0.31, 0.40].map(q0 => ({axis: 'frequency', ...longWave, q0}));
const contrastScan = [0.16, 0.25, 0.40, 0.65, 0.82].map(delta => ({axis: 'mass', ...longWave, delta}));
const longWaveRows = [...frequencyScan, ...contrastScan].map(({axis, ...parameters}) => {
  const [, heavy, light] = simulate(parameters).rows;
  const {q0, delta} = parameters;
  const omega = physics.omega(q0);
  const meanR = (heavy.R + light.R) / 2;
  return {axis, q0, omega, delta, heavyR: heavy.R, lightR: light.R, meanR};
});
writeCsv('long-wave', 'scan,q,omega,delta,RHeavy,RLight,x,RFrequency,RMass',
  longWaveRows.map(({axis, q0, omega, delta, heavyR, lightR, meanR}) => [
    axis, q0, omega, delta, heavyR, lightR, delta * omega / 2,
    axis === 'frequency' ? meanR : 'nan', axis === 'mass' ? meanR : 'nan',
  ]));
const slopeData = (axis, key) => longWaveRows.filter(row => row.axis === axis)
  .map(row => [row[key], row.meanR]);

const percent = ratio => (ratio * 100).toFixed(3);
const signed = value => value === 0 ? '0.000' : (value > 0 ? '+' : '') + value.toFixed(3);
const scientific = value => {
  const [mantissa, exponent] = value.toExponential(1).split('e');
  return mantissa + '\\times10^{' + Number(exponent) + '}';
};
const max = (rows, read) => Math.max(...rows.map(read));
const numbers = {
  ControlLeakage: scientific(control.R),
  EdgeEnergy: scientific(max(rows, row => row.maxEdge)),
  CentralEnergy: scientific(max(rows, row => row.near)),
  ReflectionAngleGap: phaseGap(heavy, light).toFixed(3),
  SmallContrastPhaseGap: scanPhaseGaps[0].toFixed(3),
  LargeContrastPhaseGap: scanPhaseGaps.at(-1).toFixed(3),
  TheoreticalR: percent(heavy.theory.R),
  TheoreticalT: percent(heavy.theory.T),
  MonoReflection: percent(law.single),
  PacketReflection: percent(law.packet),
  DetectorSE: percent(Math.sqrt(law.packet * (1 - law.packet) / detectorTrials)),
  TheoreticalPhiR: heavy.theory.phaseR.toFixed(3),
  TheoreticalPhiT: heavy.theory.phaseT.toFixed(3),
  TheoreticalDelay: heavy.theory.delay.toFixed(3),
  ScanEnergyError: (max(scan, row =>
    Math.max(Math.abs(row.R - row.theory.R), Math.abs(row.T - row.theory.T))) * 100).toFixed(5),
  ReflectionSymmetryError: scientific(Math.max(...reflectionDifferences)),
  SlopeFrequency: logSlope(slopeData('frequency', 'omega')).toFixed(3),
  SlopeMass: logSlope(slopeData('mass', 'delta')).toFixed(3),
  OriginalDrift: (max(rows, row => row.maxDrift) * 100).toFixed(5),
  RefinedDrift: (max(refined.rows, row => row.maxDrift) * 100).toFixed(5),
  StepSize: run.config.dt.toFixed(2),
  Sites: 2 * run.config.half + 1,
  RefinedSites: 2 * refined.run.config.half + 1,
  RefinedStepSize: refined.run.config.dt.toFixed(2),
  ReflectanceChange: (Math.abs(refined.rows[1].R - heavy.R) * 100).toFixed(6),
  WideHeavyDelay: signed(wideHeavy.delayT),
  WideHeavyArrival: signed(wideHeavy.arrivalShift),
  WideLightArrival: signed(wideLight.arrivalShift),
};
const table = rows.map((row, i) => [
  ['無雜質', '重雜質', '輕雜質'][i],
  '$' + (row.eta > 0 ? '+' : '') + row.eta.toFixed(2) + '$',
  percent(row.R), percent(row.T),
  row.phaseR === null ? '---' : '$' + signed(row.phaseR) + '$',
  '$' + signed(row.phaseT) + '$',
  row.delayR === null ? '---' : '$' + signed(row.delayR) + '$',
  ...[row.delayT, row.arrivalShift].map(value => '$' + signed(value) + '$'),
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
