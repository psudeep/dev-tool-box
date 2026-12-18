import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  LOAD_TEST_PRESETS,
  runLoadTest,
  exportLoadTestMarkdown,
  exportLoadTestCsv,
  exportLoadTestHtml,
} from '../utils/loadTestEngine';
import { storeGet, storeSet } from '../utils/storage';

const LOAD_HISTORY_KEY = 'api-load-history';
const MAX_HISTORY_ENTRIES = 15;

function formatBytes(b) {
  if (!b) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1048576).toFixed(2)} MB`;
}

function downloadTextFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function LoadTestPanel({
  method,
  url,
  requestName,
  executeSingleRequest,
  onToast,
}) {
  const [config, setConfig] = useState({
    totalRequests: 50,
    concurrency: 10,
    rampUpSec: 1,
    delayMs: 0,
    timeoutMs: 15000,
    expectedStatus: '2xx',
    bodyContains: '',
    slaP95Ms: 500,
    slaMaxErrorPct: 1,
  });

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [report, setReport] = useState(null);
  const [lastSamples, setLastSamples] = useState([]);
  const [history, setHistory] = useState(() => storeGet(LOAD_HISTORY_KEY, []));
  const [showHistory, setShowHistory] = useState(false);

  const abortRef = useRef(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const endpointHistory = useMemo(
    () => history.filter((h) => h.url === url && h.method === method),
    [history, url, method]
  );

  // Previous run for the same endpoint to highlight performance regressions/improvements
  const previousRun = useMemo(() => {
    if (!report) return endpointHistory[0] || null;
    return endpointHistory.find((h) => h.id !== report.id) || null;
  }, [endpointHistory, report]);

  const applyPreset = (preset) => {
    setConfig((prev) => ({
      ...prev,
      totalRequests: preset.totalRequests,
      concurrency: preset.concurrency,
      rampUpSec: preset.rampUpSec,
      delayMs: preset.delayMs,
      timeoutMs: preset.timeoutMs,
      slaP95Ms: preset.slaP95Ms,
      slaMaxErrorPct: preset.slaMaxErrorPct,
    }));
  };

  const handleStart = async () => {
    if (!url || !url.trim()) {
      onToast?.('Enter a request URL first before running a load test');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setProgress({
      completed: 0,
      total: Number(config.totalRequests) || 10,
      succeeded: 0,
      failed: 0,
      rps: 0,
      elapsedMs: 0,
      statusBuckets: { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0, ERR: 0 },
    });

    try {
      const { report: nextReport, samples } = await runLoadTest({
        executeOne: ({ signal }) => executeSingleRequest({ timeoutMs: Number(config.timeoutMs) || 15000, signal }),
        config,
        meta: { method, url, requestName },
        onProgress: (p) => setProgress(p),
        signal: controller.signal,
      });

      setReport(nextReport);
      setLastSamples(samples);

      const nextHistory = [nextReport, ...history].slice(0, MAX_HISTORY_ENTRIES);
      setHistory(nextHistory);
      storeSet(LOAD_HISTORY_KEY, nextHistory);

      onToast?.(
        nextReport.aborted
          ? `Load test stopped (${nextReport.total} completed)`
          : nextReport.sla.overallPass
          ? `Load test PASSED — ${nextReport.rps} req/s · p95 ${nextReport.latency.p95}ms`
          : `Load test finished with SLA breach (p95 ${nextReport.latency.p95}ms · ${nextReport.errorRate}% err)`
      );
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleCopyMd = () => {
    if (!report) return;
    navigator.clipboard.writeText(exportLoadTestMarkdown(report));
    onToast?.('QA Load Test summary (Markdown) copied to clipboard');
  };

  const handleExportCsv = () => {
    if (!lastSamples.length) return;
    const csv = exportLoadTestCsv(lastSamples);
    downloadTextFile(csv, `load-test-${Date.now()}.csv`, 'text/csv;charset=utf-8');
    onToast?.('Exported per-request CSV');
  };

  const handleExportHtml = () => {
    if (!report) return;
    const html = exportLoadTestHtml(report);
    downloadTextFile(html, `load-test-report-${Date.now()}.html`, 'text/html;charset=utf-8');
    onToast?.('Exported Executive HTML Report');
  };

  const pctProgress = progress ? Math.min(100, Math.round((progress.completed / Math.max(1, progress.total)) * 100)) : 0;
  const p95Delta = report && previousRun ? report.latency.p95 - previousRun.latency.p95 : null;
  const rpsDelta = report && previousRun ? Math.round((report.rps - previousRun.rps) * 10) / 10 : null;

  return (
    <div className="apt-lt">
      {/* Top configuration card */}
      <div className="apt-lt-config">
        <div className="apt-lt-presets">
          <span className="apt-lt-presets-lbl">Presets:</span>
          {LOAD_TEST_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`apt-lt-preset-btn ${
                config.totalRequests === p.totalRequests && config.concurrency === p.concurrency ? 'active' : ''
              }`}
              disabled={running}
              onClick={() => applyPreset(p)}
              title={p.desc}
            >
              {p.label} <span>({p.totalRequests} · {p.concurrency}u)</span>
            </button>
          ))}
          <div style={{ flex: 1 }} />
          {endpointHistory.length > 0 && (
            <button
              type="button"
              className={`apt-copy-btn ${showHistory ? 'active' : ''}`}
              onClick={() => setShowHistory((s) => !s)}
            >
              History ({endpointHistory.length})
            </button>
          )}
          {running ? (
            <button type="button" className="apt-lt-stop-btn" onClick={handleStop}>
              ■ Stop Test
            </button>
          ) : (
            <button
              type="button"
              className="apt-lt-run-btn"
              disabled={!url?.trim()}
              onClick={handleStart}
            >
              ▶ Run Load Test
            </button>
          )}
        </div>

        {/* Traffic & QA SLA parameters */}
        <div className="apt-lt-grid-inputs">
          <label className="apt-lt-field">
            <span>Total Requests</span>
            <input
              type="number"
              min="1"
              max="2000"
              aria-label="Total Requests"
              disabled={running}
              value={config.totalRequests}
              onChange={(e) => setConfig((c) => ({ ...c, totalRequests: Math.max(1, parseInt(e.target.value, 10) || 1) }))}
            />
          </label>
          <label className="apt-lt-field">
            <span>Concurrency (Users)</span>
            <input
              type="number"
              min="1"
              max="100"
              aria-label="Concurrency"
              disabled={running}
              value={config.concurrency}
              onChange={(e) => setConfig((c) => ({ ...c, concurrency: Math.max(1, parseInt(e.target.value, 10) || 1) }))}
            />
          </label>
          <label className="apt-lt-field">
            <span>Ramp-up (sec)</span>
            <input
              type="number"
              min="0"
              max="60"
              step="0.5"
              aria-label="Ramp-up seconds"
              disabled={running}
              value={config.rampUpSec}
              onChange={(e) => setConfig((c) => ({ ...c, rampUpSec: Math.max(0, parseFloat(e.target.value) || 0) }))}
            />
          </label>
          <label className="apt-lt-field">
            <span>Delay / Think (ms)</span>
            <input
              type="number"
              min="0"
              max="10000"
              aria-label="Delay ms"
              disabled={running}
              value={config.delayMs}
              onChange={(e) => setConfig((c) => ({ ...c, delayMs: Math.max(0, parseInt(e.target.value, 10) || 0) }))}
            />
          </label>
          <label className="apt-lt-field">
            <span>SLA p95 ≤ (ms)</span>
            <input
              type="number"
              min="0"
              max="60000"
              aria-label="SLA p95 ms"
              disabled={running}
              value={config.slaP95Ms}
              onChange={(e) => setConfig((c) => ({ ...c, slaP95Ms: Math.max(0, parseInt(e.target.value, 10) || 0) }))}
            />
          </label>
          <label className="apt-lt-field">
            <span>Max Error %</span>
            <input
              type="number"
              min="0"
              max="100"
              step="0.5"
              aria-label="Max error rate percent"
              disabled={running}
              value={config.slaMaxErrorPct}
              onChange={(e) => setConfig((c) => ({ ...c, slaMaxErrorPct: Math.max(0, parseFloat(e.target.value) || 0) }))}
            />
          </label>
          <label className="apt-lt-field">
            <span>Expected Status</span>
            <select
              aria-label="Expected status"
              disabled={running}
              value={config.expectedStatus}
              onChange={(e) => setConfig((c) => ({ ...c, expectedStatus: e.target.value }))}
            >
              <option value="2xx">Any 2xx</option>
              <option value="200">200 OK</option>
              <option value="201">201 Created</option>
              <option value="204">204 No Content</option>
              <option value="any">Any HTTP</option>
            </select>
          </label>
          <label className="apt-lt-field apt-lt-field--wide">
            <span>Body Assertion (must contain)</span>
            <input
              type="text"
              aria-label="Body assertion"
              placeholder='Optional e.g. "status":"ok"'
              disabled={running}
              value={config.bodyContains}
              onChange={(e) => setConfig((c) => ({ ...c, bodyContains: e.target.value }))}
            />
          </label>
        </div>
      </div>

      {/* Live progress bar */}
      {running && progress && (
        <div className="apt-lt-progress">
          <div className="apt-lt-progress-top">
            <span>
              Running <strong>{progress.completed} / {progress.total}</strong> ({pctProgress}%)
            </span>
            <span className="apt-lt-progress-live">
              <span>{progress.rps} req/s</span>
              <span className="ok">✓ {progress.succeeded}</span>
              {progress.failed > 0 && <span className="err">✗ {progress.failed}</span>}
            </span>
          </div>
          <div className="apt-lt-bar-track">
            <div className="apt-lt-bar-fill" style={{ width: `${pctProgress}%` }} />
          </div>
        </div>
      )}

      {/* Optional History Drawer */}
      {showHistory && endpointHistory.length > 0 && (
        <div className="apt-lt-history">
          <div className="apt-lt-section-hdr">Recent Runs for This Endpoint</div>
          <div className="apt-lt-history-list">
            {endpointHistory.map((h) => (
              <button
                key={h.id}
                type="button"
                className={`apt-lt-hist-item ${report?.id === h.id ? 'active' : ''}`}
                onClick={() => {
                  setReport(h);
                  setLastSamples([]);
                  setShowHistory(false);
                }}
              >
                <span className={`apt-lt-verdict-dot ${h.sla.overallPass ? 'pass' : 'fail'}`} />
                <span>{new Date(h.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                <span>{h.total} req · {h.config.concurrency}u</span>
                <strong>{h.rps} req/s</strong>
                <span>p95: {h.latency.p95}ms</span>
                <span>{h.successRate}% ok</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Empty state */}
      {!running && !report && (
        <div className="apt-resp-empty" style={{ padding: '26px 16px' }}>
          <p>Run a load test to benchmark throughput, p95 latency, and SLA compliance</p>
          <span className="apt-hint">
            Built for <strong>QA &amp; Product sign-off</strong>: validate SLA latency thresholds, body assertions, and export executive Markdown / CSV / HTML reports.
          </span>
        </div>
      )}

      {/* Results Dashboard */}
      {report && (
        <div className="apt-lt-results">
          {/* Executive Verdict Banner */}
          <div className={`apt-lt-verdict ${report.sla.overallPass ? 'pass' : 'fail'}`}>
            <div className="apt-lt-verdict-head">
              <div className="apt-lt-verdict-left">
                <span className={`apt-lt-verdict-badge ${report.sla.overallPass ? 'pass' : 'fail'}`}>
                  {report.sla.overallPass ? '✓ PASS — MEETS SLA' : '✕ SLA BREACH'}
                </span>
                {report.aborted && <span className="apt-pill">Stopped early</span>}
                {report.sla.checks.map((chk) => (
                  <span key={chk.id} className={`apt-lt-sla-chip ${chk.passed ? 'pass' : 'fail'}`}>
                    {chk.passed ? '✓' : '✗'} {chk.label} ({chk.actual})
                  </span>
                ))}
              </div>
              <div className="apt-lt-export-btns">
                <button type="button" className="apt-copy-btn" onClick={handleCopyMd}>
                  Copy MD Summary
                </button>
                {lastSamples.length > 0 && (
                  <button type="button" className="apt-copy-btn" onClick={handleExportCsv}>
                    Export CSV
                  </button>
                )}
                <button type="button" className="apt-copy-btn" onClick={handleExportHtml}>
                  HTML Report
                </button>
              </div>
            </div>
            <p className="apt-lt-exec-text">{report.executiveSummary}</p>
            {previousRun && p95Delta !== null && (
              <div className="apt-lt-baseline">
                <span>vs. previous run:</span>
                <strong className={p95Delta <= 0 ? 'ok' : 'err'}>
                  p95 {p95Delta <= 0 ? `${p95Delta}ms faster` : `+${p95Delta}ms slower`}
                </strong>
                <span>·</span>
                <strong className={rpsDelta >= 0 ? 'ok' : 'err'}>
                  RPS {rpsDelta >= 0 ? `+${rpsDelta}` : rpsDelta} req/s
                </strong>
              </div>
            )}
          </div>

          {/* KPI Cards */}
          <div className="apt-lt-kpis">
            <div className="apt-lt-kpi">
              <span className="apt-lt-kpi-lbl">Throughput</span>
              <span className="apt-lt-kpi-val">{report.rps} <small>req/s</small></span>
              <span className="apt-lt-kpi-sub">~{report.estHourlyCapacity.toLocaleString()} req/hr</span>
            </div>
            <div className="apt-lt-kpi">
              <span className="apt-lt-kpi-lbl">Success Rate</span>
              <span className={`apt-lt-kpi-val ${report.errorRate === 0 ? 'ok' : 'err'}`}>
                {report.successRate}%
              </span>
              <span className="apt-lt-kpi-sub">{report.succeeded} ok · {report.failed} failed</span>
            </div>
            <div className="apt-lt-kpi">
              <span className="apt-lt-kpi-lbl">p95 Latency</span>
              <span className="apt-lt-kpi-val">{report.latency.p95} <small>ms</small></span>
              <span className="apt-lt-kpi-sub">p50: {report.latency.p50}ms · p99: {report.latency.p99}ms</span>
            </div>
            <div className="apt-lt-kpi">
              <span className="apt-lt-kpi-lbl">Avg / Range</span>
              <span className="apt-lt-kpi-val">{report.latency.avg} <small>ms</small></span>
              <span className="apt-lt-kpi-sub">{report.latency.min}–{report.latency.max}ms · {formatBytes(report.totalBytes)}</span>
            </div>
          </div>

          {/* Charts Row: Latency Distribution + Status Codes */}
          <div className="apt-lt-charts">
            <div className="apt-lt-card">
              <div className="apt-lt-section-hdr">Latency Distribution</div>
              <div className="apt-lt-hist">
                {report.histogram.map((b, i) => (
                  <div key={i} className="apt-lt-hist-row">
                    <span className="apt-lt-hist-lbl">{b.label}</span>
                    <div className="apt-lt-hist-track">
                      <div className="apt-lt-hist-bar" style={{ width: `${Math.max(2, b.pct)}%` }} />
                    </div>
                    <span className="apt-lt-hist-val">
                      {b.count} <small>({b.sharePct ?? 100}%)</small>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="apt-lt-card">
              <div className="apt-lt-section-hdr">HTTP Status &amp; Failure Diagnostics</div>
              <div className="apt-lt-statuses">
                {Object.entries(report.statusCounts).map(([code, count]) => {
                  const num = Number(code);
                  const cls =
                    code === 'ERR' || num >= 500
                      ? 'err'
                      : num >= 400
                      ? 'warn'
                      : num >= 200 && num < 300
                      ? 'ok'
                      : 'info';
                  const pct = Math.round((count / Math.max(1, report.total)) * 100);
                  return (
                    <div key={code} className="apt-lt-status-row">
                      <span className={`apt-lt-status-code ${cls}`}>{code}</span>
                      <div className="apt-lt-hist-track">
                        <div className={`apt-lt-status-bar ${cls}`} style={{ width: `${pct}%` }} />
                      </div>
                      <span className="apt-lt-hist-val">{count} ({pct}%)</span>
                    </div>
                  );
                })}
              </div>

              {report.failureBreakdown.length > 0 && (
                <div className="apt-lt-failures">
                  <div className="apt-lt-section-hdr" style={{ marginTop: 10 }}>
                    Top Failure Reasons
                  </div>
                  {report.failureBreakdown.map((f, i) => (
                    <div key={i} className="apt-lt-fail-row">
                      <div className="apt-lt-fail-head">
                        <span className="err">{f.reason}</span>
                        <span className="apt-pill">{f.count}x</span>
                      </div>
                      {f.sample && <code className="apt-lt-fail-sample">{f.sample}</code>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
