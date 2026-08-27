/*
 * Pure measurement/statistics helpers.  This file intentionally has no DOM
 * dependencies so the boundary rules can be checked with `node core.test.js`.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.TouchSpeedCore = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const BINS = [
    { key: 'under10', label: '<10ms', min: -Infinity, max: 10 },
    { key: 'from10to15', label: '10–15ms', min: 10, max: 15 },
    { key: 'from15to20', label: '15–20ms', min: 15, max: 20 },
    { key: 'from20to25', label: '20–25ms', min: 20, max: 25 },
    { key: 'from25to30', label: '25–30ms', min: 25, max: 30 },
    { key: 'from30to50', label: '30–50ms', min: 30, max: 50 },
    { key: 'over50', label: '>50ms', min: 50, max: Infinity }
  ];

  function finiteNonNegative(values) {
    return values.filter(function (value) { return Number.isFinite(value) && value >= 0; });
  }

  function intervalsFrom(times) {
    const intervals = [];
    for (let i = 1; i < times.length; i += 1) intervals.push(times[i] - times[i - 1]);
    return intervals;
  }

  // The window is (end - 1000, end].  An event exactly 1000 ms old is excluded.
  // This half-open convention prevents a boundary event belonging to two adjacent
  // 1-second windows when a caller samples at exactly 1000 ms intervals.
  function windowCount(times, end, windowMs) {
    const windowStart = end - (windowMs || 1000);
    let count = 0;
    for (let i = times.length - 1; i >= 0; i -= 1) {
      if (times[i] > end) continue;
      if (times[i] <= windowStart) break;
      count += 1;
    }
    return count;
  }

  function peakWindowCount(times, windowMs) {
    let peak = 0;
    let left = 0;
    const width = windowMs || 1000;
    // Two pointers keep this O(n), including a long unlimited-duration test.
    for (let right = 0; right < times.length; right += 1) {
      while (times[left] <= times[right] - width) left += 1;
      peak = Math.max(peak, right - left + 1);
    }
    return peak;
  }

  function distribution(intervals) {
    const rows = BINS.map(function (bin) { return { key: bin.key, label: bin.label, count: 0, percent: 0 }; });
    intervals.forEach(function (value) {
      for (let i = 0; i < BINS.length; i += 1) {
        const bin = BINS[i];
        const isLast = i === BINS.length - 1;
        const includeUpperBound = bin.key === 'from30to50';
        if (value >= bin.min && (value < bin.max || (includeUpperBound && value === bin.max) || (isLast && value > bin.min))) {
          rows[i].count += 1;
          break;
        }
      }
    });
    const total = intervals.length;
    rows.forEach(function (row) { row.percent = total ? row.count / total * 100 : 0; });
    return rows;
  }

  function rateConclusion(averageCps) {
    if (averageCps >= 48) return '基本达到 50 CPS';
    if (averageCps >= 45) return '接近 50 CPS，但存在一定损失';
    if (averageCps >= 40) return '明显低于标称 50 CPS';
    return '未达到标称速度';
  }

  /*
   * Transparent rhythm rule:
   * - "bursty" requires a near-50 result plus at least 15% sub-5 ms gaps and
   *   5% gaps above 50 ms. This flags a burst followed by a visible pause.
   * - "stable" requires at least 70% of all intervals in the 15–25 ms band.
   */
  function rhythmConclusion(averageCps, intervals) {
    if (!intervals.length) return '样本不足，无法判断点击节奏。';
    const fast = intervals.filter(function (value) { return value < 5; }).length / intervals.length;
    const long = intervals.filter(function (value) { return value > 50; }).length / intervals.length;
    const nearTwenty = intervals.filter(function (value) { return value >= 15 && value < 25; }).length / intervals.length;
    if (averageCps >= 45 && fast >= 0.15 && long >= 0.05) {
      return '触摸存在成簇/突发特征，并非稳定约 20ms 一次。';
    }
    if (nearTwenty >= 0.70) return '点击节奏较稳定，与 50 CPS 的理论 20ms 间隔较接近。';
    return '点击间隔波动较明显，未集中在约 20ms。';
  }

  function summarize(rawTimes, durationMs, nowMs) {
    const times = finiteNonNegative(rawTimes);
    const duration = Math.max(0, Number(durationMs) || 0);
    const intervals = intervalsFrom(times);
    const total = times.length;
    const sum = intervals.reduce(function (a, b) { return a + b; }, 0);
    const averageCps = duration ? total / duration * 1000 : 0;
    const recentCps = windowCount(times, Number.isFinite(nowMs) ? nowMs : duration, 1000);
    const peakCps = peakWindowCount(times, 1000);
    return {
      total: total,
      durationMs: duration,
      averageCps: averageCps,
      recentCps: recentCps,
      peakCps: peakCps,
      achievement: averageCps / 50 * 100,
      intervals: intervals,
      averageInterval: intervals.length ? sum / intervals.length : 0,
      shortestInterval: intervals.length ? Math.min.apply(null, intervals) : 0,
      longestInterval: intervals.length ? Math.max.apply(null, intervals) : 0,
      distribution: distribution(intervals),
      conclusion: rateConclusion(averageCps),
      rhythm: rhythmConclusion(averageCps, intervals)
    };
  }

  return { BINS: BINS, intervalsFrom: intervalsFrom, windowCount: windowCount, peakWindowCount: peakWindowCount, distribution: distribution, rhythmConclusion: rhythmConclusion, summarize: summarize };
}));
