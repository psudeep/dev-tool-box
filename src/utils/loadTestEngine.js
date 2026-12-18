/**
 * QA & Product-ready API Load Testing Engine.
 * Runs concurrent HTTP requests with ramp-up, think-time, SLA checks, body assertions,
 * percentile latency statistics, histograms, and stakeholder report exports.
 */

export const LOAD_TEST_PRESETS = [
  {
    id: 'smoke',
    label: 'Smoke',
    desc: 'Quick sanity check before deeper tests',
    totalRequests: 10,
    concurrency: 2,
    rampUpSec: 0,
    delayMs: 0,
    timeoutMs: 15000,
    slaP95Ms: 800,
    slaMaxErrorPct: 0,
  },
  {
    id: 'standard',
    label: 'Standard',
    desc: 'Typical production API traffic check',
    totalRequests: 50,
    concurrency: 10,
    rampUpSec: 1,
    delayMs: 0,
    timeoutMs: 15000,
    slaP95Ms: 500,
    slaMaxErrorPct: 1,
  },
  {
    id: 'stress',
    label: 'Stress',
    desc: 'Sustained high concurrency for release sign-off',
    totalRequests: 200,
    concurrency: 25,
    rampUpSec: 2,
    delayMs: 0,
    timeoutMs: 20000,
    slaP95Ms: 1000,
    slaMaxErrorPct: 2,
  },
  {
    id: 'spike',
    label: 'Spike',
    desc: 'Sudden burst (campaign / flash-sale simulation)',
    totalRequests: 100,
    concurrency: 50,
    rampUpSec: 0,
    delayMs: 0,
    timeoutMs: 20000,
    slaP95Ms: 1500,
    slaMaxErrorPct: 5,
  },
];

export function percentile(sortedNumbers, p) {
  if (!sortedNumbers.length) return 0;
  if (sortedNumbers.length === 1) return sortedNumbers[0];
  const rank = (p / 100) * (sortedNumbers.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  if (lo === hi) return sortedNumbers[lo];
  const weight = rank - lo;
  return Math.round(sortedNumbers[lo] + weight * (sortedNumbers[hi] - sortedNumbers[lo]));
}

export function evaluateSamplePass(sample, config) {
  if (sample.error) {
    return { ok: false, reason: sample.errorMessage || 'Network / Timeout Error' };
  }

  const expected = config.expectedStatus || '2xx';
  const status = Number(sample.status) || 0;
  let statusOk = true;
  if (expected === '2xx') {
    statusOk = status >= 200 && status < 300;
  } else if (expected === 'any') {
    statusOk = status > 0;
  } else {
    statusOk = status === Number(expected);
  }

  if (!statusOk) {
    return { ok: false, reason: `HTTP ${status} (expected ${expected})` };
  }

  const bodyContains = (config.bodyContains || '').trim();
  if (bodyContains) {
    const bodyText = typeof sample.bodyPreview === 'string' ? sample.bodyPreview : '';
    const fullBody = typeof sample.body === 'string' ? sample.body : bodyText;
    if (!fullBody.includes(bodyContains)) {
      return { ok: false, reason: `Body missing "${bodyContains}"` };
    }
  }

  return { ok: true, reason: '' };
}

function buildHistogram(sortedLatencies, bucketCount = 8) {
  if (!sortedLatencies.length) return [];
  const min = sortedLatencies[0];
  const max = sortedLatencies[sortedLatencies.length - 1];
  if (min === max) {
    return [{ label: `${min}ms`, min, max, count: sortedLatencies.length, pct: 100 }];
  }

  const actualBuckets = Math.min(bucketCount, Math.max(4, Math.ceil(Math.sqrt(sortedLatencies.length))));
  const step = Math.max(1, Math.ceil((max - min + 1) / actualBuckets));
  const buckets = Array.from({ length: actualBuckets }, (_, i) => {
    const lo = min + i * step;
    const hi = i === actualBuckets - 1 ? max : lo + step - 1;
    return { label: `${lo}–${hi}ms`, min: lo, max: hi, count: 0, pct: 0 };
  });

  sortedLatencies.forEach((v) => {
    const idx = Math.min(actualBuckets - 1, Math.floor((v - min) / step));
    buckets[idx].count++;
  });

  const maxCount = Math.max(1, ...buckets.map((b) => b.count));
  return buckets.map((b) => ({
    ...b,
    pct: Math.round((b.count / maxCount) * 100),
    sharePct: Math.round((b.count / sortedLatencies.length) * 1000) / 10,
  }));
}

export function computeLoadTestMetrics(samples, config, durationMs, meta = {}) {
  const total = samples.length;
  const durationSec = Math.max(0.001, durationMs / 1000);
  const latencies = samples.map((s) => Math.max(0, Math.round(s.durationMs || 0))).sort((a, b) => a - b);

  let succeeded = 0;
  let failed = 0;
  let totalBytes = 0;
  const statusCounts = {};
  const failureMap = new Map();

  samples.forEach((s) => {
    totalBytes += s.size || 0;
    const statusKey = s.error ? 'ERR' : String(s.status || 'ERR');
    statusCounts[statusKey] = (statusCounts[statusKey] || 0) + 1;

    if (s.passed) {
      succeeded++;
    } else {
      failed++;
      const reason = s.failReason || `HTTP ${statusKey}`;
      const existing = failureMap.get(reason) || { reason, count: 0, sample: s.bodyPreview || s.errorMessage || '' };
      existing.count++;
      if (!existing.sample && (s.bodyPreview || s.errorMessage)) {
        existing.sample = s.bodyPreview || s.errorMessage;
      }
      failureMap.set(reason, existing);
    }
  });

  const sum = latencies.reduce((acc, v) => acc + v, 0);
  const avg = total ? Math.round(sum / total) : 0;
  const min = total ? latencies[0] : 0;
  const max = total ? latencies[latencies.length - 1] : 0;
  const p50 = percentile(latencies, 50);
  const p90 = percentile(latencies, 90);
  const p95 = percentile(latencies, 95);
  const p99 = percentile(latencies, 99);
  const rps = Math.round((total / durationSec) * 10) / 10;
  const successRate = total ? Math.round((succeeded / total) * 1000) / 10 : 0;
  const errorRate = total ? Math.round((failed / total) * 1000) / 10 : 0;
  const estHourlyCapacity = Math.round(rps * 3600);

  // Evaluate QA SLA gates
  const slaP95Target = Number(config.slaP95Ms) || 0;
  const slaErrTarget = Number.isFinite(Number(config.slaMaxErrorPct)) ? Number(config.slaMaxErrorPct) : 1;

  const p95Pass = slaP95Target > 0 ? p95 <= slaP95Target : true;
  const errorRatePass = errorRate <= slaErrTarget;
  const overallPass = total > 0 && p95Pass && errorRatePass;

  const slaChecks = [
    ...(slaP95Target > 0
      ? [
          {
            id: 'p95',
            label: `p95 ≤ ${slaP95Target} ms`,
            actual: `${p95} ms`,
            passed: p95Pass,
          },
        ]
      : []),
    {
      id: 'error-rate',
      label: `Error Rate ≤ ${slaErrTarget}%`,
      actual: `${errorRate}%`,
      passed: errorRatePass,
    },
  ];

  // Plain-English Executive Summary for QA, Product & Business Stakeholders
  const summaryParts = [
    `Executed ${total} requests at ${config.concurrency} concurrent users (${rps} req/s) in ${(durationMs / 1000).toFixed(2)}s.`,
    `${successRate}% succeeded (${succeeded}/${total}).`,
    `95% of users received a response within ${p95} ms (median ${p50} ms, max ${max} ms).`,
  ];
  if (!overallPass) {
    const breaches = [];
    if (!p95Pass) breaches.push(`p95 latency (${p95}ms) exceeded the ${slaP95Target}ms SLA`);
    if (!errorRatePass) breaches.push(`error rate (${errorRate}%) exceeded the ${slaErrTarget}% threshold`);
    summaryParts.push(`SLA Breach: ${breaches.join(' and ')}.`);
  } else {
    summaryParts.push(`All SLA targets met — estimated sustained capacity ~${estHourlyCapacity.toLocaleString()} req/hr.`);
  }

  const failureBreakdown = Array.from(failureMap.values()).sort((a, b) => b.count - a.count);

  return {
    id: meta.id || `lt_${Date.now().toString(36)}`,
    timestamp: meta.timestamp || new Date().toISOString(),
    method: meta.method || 'GET',
    url: meta.url || '',
    requestName: meta.requestName || '',
    aborted: Boolean(meta.aborted),
    config: { ...config },
    durationMs: Math.round(durationMs),
    total,
    succeeded,
    failed,
    successRate,
    errorRate,
    rps,
    estHourlyCapacity,
    totalBytes,
    latency: { min, avg, p50, p90, p95, p99, max },
    statusCounts,
    failureBreakdown,
    histogram: buildHistogram(latencies),
    sla: {
      overallPass,
      checks: slaChecks,
    },
    executiveSummary: summaryParts.join(' '),
  };
}

function sleep(ms, signal) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Execute a concurrent load test with ramp-up, optional delay, live progress callbacks, and AbortSignal.
 */
export async function runLoadTest({ executeOne, config, meta = {}, onProgress, signal }) {
  const totalRequests = Math.max(1, Math.min(2000, Math.round(Number(config.totalRequests) || 10)));
  const concurrency = Math.max(1, Math.min(totalRequests, Math.min(100, Math.round(Number(config.concurrency) || 1))));
  const rampUpMs = Math.max(0, (Number(config.rampUpSec) || 0) * 1000);
  const delayMs = Math.max(0, Number(config.delayMs) || 0);
  const normalizedConfig = {
    ...config,
    totalRequests,
    concurrency,
    rampUpSec: rampUpMs / 1000,
    delayMs,
  };

  const samples = [];
  const startTime = Date.now();
  let nextIndex = 0;
  let lastProgressEmit = 0;

  const emitProgress = (force = false) => {
    if (!onProgress) return;
    const now = Date.now();
    if (!force && now - lastProgressEmit < 100) return;
    lastProgressEmit = now;
    const elapsedMs = Math.max(1, now - startTime);
    let okCount = 0;
    let errCount = 0;
    const statusBuckets = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0, ERR: 0 };
    samples.forEach((s) => {
      if (s.passed) okCount++;
      else errCount++;
      if (s.error || !s.status) statusBuckets.ERR++;
      else if (s.status >= 200 && s.status < 300) statusBuckets['2xx']++;
      else if (s.status >= 300 && s.status < 400) statusBuckets['3xx']++;
      else if (s.status >= 400 && s.status < 500) statusBuckets['4xx']++;
      else statusBuckets['5xx']++;
    });

    onProgress({
      completed: samples.length,
      total: totalRequests,
      succeeded: okCount,
      failed: errCount,
      rps: Math.round((samples.length / (elapsedMs / 1000)) * 10) / 10,
      elapsedMs,
      statusBuckets,
    });
  };

  const worker = async (workerIdx) => {
    if (rampUpMs > 0 && concurrency > 1) {
      const startDelay = Math.round((rampUpMs * workerIdx) / (concurrency - 1));
      await sleep(startDelay, signal);
    }

    while (!signal?.aborted) {
      const idx = nextIndex++;
      if (idx >= totalRequests) break;

      const reqStart = Date.now();
      let raw;
      try {
        raw = await executeOne({ index: idx, signal });
      } catch (err) {
        raw = { error: true, status: 0, errorMessage: err?.message || 'Request failed', size: 0, body: '' };
      }
      const reqDuration = Date.now() - reqStart;

      const bodyStr = typeof raw?.body === 'string' ? raw.body : '';
      const evalRes = evaluateSamplePass(
        {
          error: Boolean(raw?.error),
          errorMessage: raw?.errorMessage || raw?.message || '',
          status: raw?.status || 0,
          body: bodyStr,
        },
        normalizedConfig
      );

      samples.push({
        index: idx + 1,
        status: raw?.status || 0,
        error: Boolean(raw?.error),
        errorMessage: raw?.errorMessage || raw?.message || '',
        durationMs: reqDuration,
        size: raw?.size || 0,
        passed: evalRes.ok,
        failReason: evalRes.reason,
        bodyPreview: bodyStr.slice(0, 160),
        timestamp: new Date().toISOString(),
      });

      emitProgress(false);

      if (delayMs > 0 && nextIndex < totalRequests && !signal?.aborted) {
        await sleep(delayMs, signal);
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, (_, i) => worker(i)));
  emitProgress(true);

  const totalDuration = Date.now() - startTime;
  const metrics = computeLoadTestMetrics(samples, normalizedConfig, totalDuration, {
    ...meta,
    aborted: Boolean(signal?.aborted),
  });

  return { report: metrics, samples };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function exportLoadTestMarkdown(report) {
  const verdict = report.sla.overallPass ? 'PASS (Meets SLA)' : 'FAIL (SLA Breach)';
  const statusList = Object.entries(report.statusCounts)
    .map(([code, count]) => `\`${code}\`: ${count}`)
    .join(' · ');

  const lines = [
    `## API Load Test Report — ${verdict}`,
    `- **Endpoint:** \`${report.method} ${report.url}\``,
    `- **Run Time:** ${new Date(report.timestamp).toLocaleString()}`,
    `- **Profile:** ${report.total} requests · ${report.config.concurrency} concurrent users · ${report.config.rampUpSec || 0}s ramp-up`,
    '',
    `> ${report.executiveSummary}`,
    '',
    '### Key Metrics',
    '| Metric | Value |',
    '|--------|-------|',
    `| Throughput | **${report.rps} req/s** (~${report.estHourlyCapacity.toLocaleString()} req/hr) |`,
    `| Success Rate | **${report.successRate}%** (${report.succeeded}/${report.total}) |`,
    `| Error Rate | ${report.errorRate}% (${report.failed} failed) |`,
    `| Latency (Min / Avg / Median) | ${report.latency.min} ms / ${report.latency.avg} ms / ${report.latency.p50} ms |`,
    `| Latency (p90 / p95 / p99 / Max) | ${report.latency.p90} ms / **${report.latency.p95} ms** / ${report.latency.p99} ms / ${report.latency.max} ms |`,
    `| Status Codes | ${statusList || '—'} |`,
  ];

  if (report.failureBreakdown.length > 0) {
    lines.push('', '### Failure Diagnostics');
    report.failureBreakdown.forEach((f) => {
      lines.push(`- **${f.reason}** (${f.count}x)${f.sample ? ` — \`${f.sample.slice(0, 90)}\`` : ''}`);
    });
  }

  return lines.join('\n');
}

export function exportLoadTestCsv(samples = []) {
  const header = 'request_index,timestamp,status,passed,duration_ms,size_bytes,failure_reason';
  const rows = samples.map((s) => {
    const safeReason = `"${String(s.failReason || '').replace(/"/g, '""')}"`;
    return `${s.index},${s.timestamp},${s.error ? 'ERR' : s.status},${s.passed},${s.durationMs},${s.size},${safeReason}`;
  });
  return [header, ...rows].join('\n');
}

export function exportLoadTestHtml(report) {
  const passColor = report.sla.overallPass ? '#10b981' : '#ef4444';
  const verdict = report.sla.overallPass ? 'PASS — MEETS SLA' : 'SLA BREACH — ACTION REQUIRED';
  const statusRows = Object.entries(report.statusCounts)
    .map(([code, cnt]) => `<tr><td><code>${escapeHtml(code)}</code></td><td>${cnt}</td><td>${((cnt / Math.max(1, report.total)) * 100).toFixed(1)}%</td></tr>`)
    .join('');
  const failureRows = report.failureBreakdown.length
    ? report.failureBreakdown
        .map((f) => `<li><strong>${escapeHtml(f.reason)}</strong> (${f.count}x) ${f.sample ? `<code>${escapeHtml(f.sample)}</code>` : ''}</li>`)
        .join('')
    : '<li>None — zero failures recorded.</li>';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Load Test Report — ${escapeHtml(report.requestName || report.url)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #0f1117; color: #e2e8f0; margin: 0; padding: 32px; }
  .card { max-width: 880px; margin: 0 auto; background: #151821; border: 1px solid #262c3a; border-radius: 12px; padding: 28px; }
  .badge { display: inline-block; padding: 5px 12px; border-radius: 999px; font-weight: 700; font-size: 12px; background: ${passColor}22; color: ${passColor}; border: 1px solid ${passColor}66; }
  h1 { margin: 12px 0 4px; font-size: 20px; }
  .meta { color: #94a3b8; font-size: 13px; font-family: monospace; margin-bottom: 16px; }
  .summary { background: #1c202c; border-left: 3px solid ${passColor}; padding: 12px 16px; border-radius: 6px; font-size: 14px; line-height: 1.5; margin-bottom: 20px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 22px; }
  .kpi { background: #1c202c; border: 1px solid #262c3a; border-radius: 8px; padding: 12px; }
  .kpi-label { font-size: 11px; text-transform: uppercase; color: #94a3b8; }
  .kpi-val { font-size: 20px; font-weight: 700; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #262c3a; }
  th { color: #94a3b8; font-size: 11px; text-transform: uppercase; }
  code { background: #1c202c; padding: 2px 6px; border-radius: 4px; font-size: 12px; }
</style>
</head>
<body>
  <div class="card">
    <span class="badge">${escapeHtml(verdict)}</span>
    <h1>API Load Test Executive Report</h1>
    <div class="meta">${escapeHtml(report.method)} ${escapeHtml(report.url)} · ${escapeHtml(new Date(report.timestamp).toLocaleString())}</div>
    <div class="summary">${escapeHtml(report.executiveSummary)}</div>
    <div class="grid">
      <div class="kpi"><div class="kpi-label">Throughput</div><div class="kpi-val">${report.rps} req/s</div></div>
      <div class="kpi"><div class="kpi-label">Success Rate</div><div class="kpi-val">${report.successRate}%</div></div>
      <div class="kpi"><div class="kpi-label">p95 Latency</div><div class="kpi-val">${report.latency.p95} ms</div></div>
      <div class="kpi"><div class="kpi-label">Median (p50)</div><div class="kpi-val">${report.latency.p50} ms</div></div>
    </div>
    <h3>Latency Breakdown</h3>
    <table>
      <thead><tr><th>Min</th><th>Avg</th><th>p50</th><th>p90</th><th>p95</th><th>p99</th><th>Max</th></tr></thead>
      <tbody><tr><td>${report.latency.min}ms</td><td>${report.latency.avg}ms</td><td>${report.latency.p50}ms</td><td>${report.latency.p90}ms</td><td><strong>${report.latency.p95}ms</strong></td><td>${report.latency.p99}ms</td><td>${report.latency.max}ms</td></tr></tbody>
    </table>
    <h3 style="margin-top:20px;">Status Code Breakdown</h3>
    <table><thead><tr><th>Status</th><th>Count</th><th>Share</th></tr></thead><tbody>${statusRows}</tbody></table>
    <h3 style="margin-top:20px;">Failure Diagnostics</h3>
    <ul>${failureRows}</ul>
  </div>
</body>
</html>`;
}
