(function () {
  'use strict';
  const core = window.TouchSpeedCore;
  const $ = function (id) { return document.getElementById(id); };
  const area = $('testArea');
  const startButton = $('startButton');
  const stopButton = $('stopButton');
  const clearButton = $('clearButton');
  const exportButton = $('exportButton');
  const copyButton = $('copyButton');
  const durationSelect = $('durationSelect');
  const status = $('status');
  const report = $('report');
  const reportSummary = $('reportSummary');
  const distributionBody = $('distributionBody');
  const manualCopy = $('manualCopy');
  const metricNodes = {};
  ['count', 'recent', 'average', 'peak', 'avgInterval', 'minInterval', 'maxInterval', 'elapsed', 'achievement'].forEach(function (key) { metricNodes[key] = $('metric-' + key); });

  let times = [];
  let testing = false;
  let acceptingInput = false;
  let startedAt = 0;
  let stoppedDuration = 0;
  let autoStopTimer = null;
  let lastPaintAt = 0;
  let activePointerIds = new Set();
  let activeTouch = false;
  const usePointer = 'PointerEvent' in window;
  const sourceName = usePointer ? 'pointerdown（主采集）' : 'touchstart（Pointer Events 不可用时的兼容采集）';

  function elapsedNow() { return testing ? performance.now() - startedAt : stoppedDuration; }
  function formatNumber(value, digits) { return Number.isFinite(value) ? value.toFixed(digits == null ? 1 : digits) : '—'; }
  function formatMs(value) { return value ? formatNumber(value, 1) + ' ms' : '—'; }

  function paint(force) {
    const now = performance.now();
    if (!force && now - lastPaintAt < 80) return;
    lastPaintAt = now;
    const data = core.summarize(times, elapsedNow(), elapsedNow());
    metricNodes.count.textContent = String(data.total);
    metricNodes.recent.textContent = String(data.recentCps);
    metricNodes.average.textContent = formatNumber(data.averageCps);
    metricNodes.peak.textContent = String(data.peakCps);
    metricNodes.avgInterval.textContent = formatMs(data.averageInterval);
    metricNodes.minInterval.textContent = formatMs(data.shortestInterval);
    metricNodes.maxInterval.textContent = formatMs(data.longestInterval);
    metricNodes.elapsed.textContent = formatNumber(data.durationMs / 1000, 2) + ' s';
    metricNodes.achievement.textContent = formatNumber(data.achievement) + '%';
  }

  function animationFrame() {
    if (testing) {
      paint(false);
      requestAnimationFrame(animationFrame);
    }
  }

  // Deliberately tiny hot path: one high-resolution timestamp append only.
  function recordInput() {
    if (!testing || !acceptingInput) return;
    times.push(performance.now() - startedAt);
  }

  function pointerDown(event) {
    if (!testing) return;
    event.preventDefault();
    // Primary touch only: concurrent fingers must never inflate CPS.
    if (event.pointerType !== 'touch' || event.isPrimary === false || activePointerIds.size > 0) return;
    activePointerIds.add(event.pointerId);
    // Keep the matching pointerup even if a tiny mechanical offset leaves the box.
    try { area.setPointerCapture(event.pointerId); } catch (ignore) { /* Safari may decline capture for a completed touch. */ }
    recordInput();
  }
  function pointerUp(event) { activePointerIds.delete(event.pointerId); }

  function touchStart(event) {
    if (!testing) return;
    event.preventDefault();
    // Fallback is registered only without Pointer Events, avoiding duplicate counts.
    if (activeTouch || event.touches.length !== 1 || event.changedTouches.length !== 1) return;
    activeTouch = true;
    recordInput();
  }
  function touchEnd() { activeTouch = false; }

  function setUiTestingState(isTesting) {
    document.body.classList.toggle('is-testing', isTesting);
    area.classList.toggle('is-active', isTesting);
    startButton.disabled = isTesting;
    stopButton.disabled = !isTesting;
    durationSelect.disabled = isTesting;
    status.textContent = isTesting ? '正在采集真实触摸输入' : (times.length ? '测试已结束' : '等待开始测试');
  }

  function begin() {
    if (testing) return;
    times = [];
    stoppedDuration = 0;
    report.hidden = true;
    manualCopy.hidden = true;
    activePointerIds.clear();
    activeTouch = false;
    testing = true;
    acceptingInput = false;
    startedAt = performance.now();
    setUiTestingState(true);
    // Ensures the initiating control event cannot be interpreted as a sample.
    queueMicrotask(function () { acceptingInput = true; });
    const chosenSeconds = Number(durationSelect.value);
    if (chosenSeconds > 0) autoStopTimer = window.setTimeout(stop, chosenSeconds * 1000);
    requestAnimationFrame(animationFrame);
    paint(true);
  }

  function reportText(data) {
    const rows = data.distribution.map(function (row) { return row.label + '：' + row.count + '（' + formatNumber(row.percent) + '%）'; }).join('\n');
    return [
      'iPhone 连点器 / 自动点击器速度测试报告',
      '测试时长：' + formatNumber(data.durationMs / 1000, 2) + ' s',
      '累计点击：' + data.total,
      '平均 CPS：' + formatNumber(data.averageCps),
      '峰值 CPS（滑动 1 秒）：' + data.peakCps,
      '50 CPS 达成率：' + formatNumber(data.achievement) + '%',
      '平均 interval：' + formatMs(data.averageInterval),
      '最短 interval：' + formatMs(data.shortestInterval),
      '最长 interval：' + formatMs(data.longestInterval),
      '结论：' + data.conclusion,
      '节奏分析：' + data.rhythm,
      'interval 分布：', rows
    ].join('\n');
  }

  function showReport() {
    const data = core.summarize(times, stoppedDuration, stoppedDuration);
    reportSummary.textContent = reportText(data);
    distributionBody.replaceChildren();
    data.distribution.forEach(function (row) {
      const tr = document.createElement('tr');
      [row.label, String(row.count), formatNumber(row.percent) + '%'].forEach(function (text) {
        const td = document.createElement('td'); td.textContent = text; tr.appendChild(td);
      });
      distributionBody.appendChild(tr);
    });
    report.hidden = false;
  }

  function stop() {
    if (!testing) return;
    stoppedDuration = performance.now() - startedAt;
    testing = false;
    acceptingInput = false;
    if (autoStopTimer !== null) { clearTimeout(autoStopTimer); autoStopTimer = null; }
    activePointerIds.clear();
    activeTouch = false;
    setUiTestingState(false);
    paint(true);
    showReport();
  }

  function clearAll() {
    if (testing) return;
    times = [];
    stoppedDuration = 0;
    report.hidden = true;
    manualCopy.hidden = true;
    status.textContent = '等待开始测试';
    paint(true);
  }

  function exportCsv() {
    if (!times.length) { status.textContent = '暂无可导出的测试数据'; return; }
    const lines = ['sequence,elapsed_ms,interval_ms'];
    times.forEach(function (time, index) {
      const interval = index ? time - times[index - 1] : '';
      lines.push([index + 1, time.toFixed(3), interval === '' ? '' : interval.toFixed(3)].join(','));
    });
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url; link.download = 'iphone-touch-speed-' + Date.now() + '.csv';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function copyReport() {
    const data = core.summarize(times, elapsedNow(), elapsedNow());
    const text = reportText(data);
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () {
        status.textContent = '测试报告已复制';
      }).catch(showManualCopy);
    } else showManualCopy();
    function showManualCopy() {
      manualCopy.value = text;
      manualCopy.hidden = false;
      manualCopy.focus(); manualCopy.select();
      status.textContent = '无法自动复制：请长按或选择下方文本后复制';
    }
  }

  if (usePointer) {
    area.addEventListener('pointerdown', pointerDown, { passive: false });
    area.addEventListener('pointerup', pointerUp, { passive: false });
    area.addEventListener('pointercancel', pointerUp, { passive: false });
    // Backup cleanup if Safari does not honor pointer capture for a very short tap.
    window.addEventListener('pointerup', pointerUp, { passive: true });
    window.addEventListener('pointercancel', pointerUp, { passive: true });
  } else {
    area.addEventListener('touchstart', touchStart, { passive: false });
    area.addEventListener('touchend', touchEnd, { passive: false });
    area.addEventListener('touchcancel', touchEnd, { passive: false });
    window.addEventListener('touchend', touchEnd, { passive: true });
    window.addEventListener('touchcancel', touchEnd, { passive: true });
  }
  startButton.addEventListener('click', begin);
  stopButton.addEventListener('click', stop);
  clearButton.addEventListener('click', clearAll);
  exportButton.addEventListener('click', exportCsv);
  copyButton.addEventListener('click', copyReport);

  $('ua').textContent = navigator.userAgent;
  $('pointerSupport').textContent = usePointer ? '支持' : '不支持';
  $('touchSupport').textContent = ('ontouchstart' in window || navigator.maxTouchPoints > 0) ? '支持' : '不支持';
  $('source').textContent = sourceName;
  paint(true);
}());
