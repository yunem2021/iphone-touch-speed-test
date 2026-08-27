'use strict';
const assert = require('node:assert/strict');
const core = require('./core.js');

function stream(cps, durationMs) {
  const step = 1000 / cps; const result = [];
  // Multiplication deliberately avoids accumulated `t += step` rounding drift
  // that could turn the 1000 ms boundary into 999.999999... in a test fixture.
  for (let i = 0; i * step < durationMs; i += 1) result.push(i * step);
  return result;
}
function approx(actual, expected, tolerance, message) { assert.ok(Math.abs(actual - expected) <= tolerance, message + ': expected ' + expected + ', got ' + actual); }

const expectedBin = { 10: 'over50', 20: 'from30to50', 50: 'from20to25', 75: 'from10to15', 100: 'from10to15' };
[10, 20, 50, 75, 100].forEach(function (cps) {
  const result = core.summarize(stream(cps, 10000), 10000, 9999);
  assert.equal(result.total, cps * 10, cps + ' CPS event total');
  approx(result.averageCps, cps, 1e-7, cps + ' CPS average');
  assert.equal(result.recentCps, cps, cps + ' CPS current sliding window');
  assert.equal(result.peakCps, cps, cps + ' CPS peak sliding window');
  approx(result.averageInterval, 1000 / cps, 1e-6, cps + ' CPS interval');
  assert.equal(result.distribution.find(function (r) { return r.key === expectedBin[cps]; }).count, cps * 10 - 1, cps + ' CPS interval distribution');
});

// Half-open window: 0 ms is excluded at 1000 ms, preventing an off-by-one 51.
const fifty = stream(50, 2000);
assert.equal(core.windowCount(fifty, 1000), 50, 'event at exactly 1000 ms window age is excluded');
assert.equal(core.windowCount(fifty, 999.999), 50, 'events inside window are counted');

const stable = core.summarize(stream(50, 10000), 10000, 10000);
assert.match(stable.rhythm, /较稳定/);
// 10 events every 200 ms: 0 ms gaps inside each burst, 200 ms before next burst.
const burst = []; for (let base = 0; base < 10000; base += 200) for (let i = 0; i < 10; i += 1) burst.push(base + i * 1);
const bursty = core.summarize(burst, 10000, 10000);
approx(bursty.averageCps, 50, 1e-7, 'bursty average CPS');
assert.match(bursty.rhythm, /成簇\/突发/);
console.log('All core logic tests passed.');
