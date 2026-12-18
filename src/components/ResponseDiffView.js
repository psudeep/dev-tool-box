import React, { useMemo, useState, useEffect } from 'react';
import {
  tryParseJson,
  stripVolatileKeys,
  computeJsonStructuralDiff,
  computeSideBySideLineDiff,
  formatDiffValue,
  buildDiffMarkdownReport,
} from '../utils/responseDiff';

function formatBytes(b) {
  if (!Number.isFinite(b)) return '0 B';
  const sign = b < 0 ? '-' : '';
  const abs = Math.abs(b);
  if (abs < 1024) return `${sign}${abs} B`;
  if (abs < 1048576) return `${sign}${(abs / 1024).toFixed(1)} KB`;
  return `${sign}${(abs / 1048576).toFixed(2)} MB`;
}

export default function ResponseDiffView({
  method,
  url,
  currentResponse,
  savedResponses = [],
  initialBaselineId = '',
  onSaveCurrent,
  onCopyToast,
}) {
  const [baselineId, setBaselineId] = useState(
    () => initialBaselineId || savedResponses[0]?.id || ''
  );
  const [targetId, setTargetId] = useState('__current__');
  const [viewMode, setViewMode] = useState('side-by-side'); // 'side-by-side' | 'json'
  const [onlyChanges, setOnlyChanges] = useState(false);
  const [ignoreVolatile, setIgnoreVolatile] = useState(false);

  // Sync baseline selection when triggered via "Compare" on a Saved Response
  useEffect(() => {
    if (initialBaselineId && savedResponses.some((s) => s.id === initialBaselineId)) {
      setBaselineId(initialBaselineId);
      setTargetId('__current__');
    } else if (!savedResponses.some((s) => s.id === baselineId)) {
      setBaselineId(savedResponses[0]?.id || '');
    }
  }, [initialBaselineId, savedResponses, baselineId]);

  const baseline = useMemo(
    () => savedResponses.find((s) => s.id === baselineId) || savedResponses[0] || null,
    [savedResponses, baselineId]
  );

  const target = useMemo(() => {
    if (targetId === '__current__') return currentResponse || null;
    return savedResponses.find((s) => s.id === targetId) || null;
  }, [targetId, currentResponse, savedResponses]);

  const diffComputation = useMemo(() => {
    if (!baseline || !target) return null;

    const leftParsed = tryParseJson(baseline.bodyStr || '');
    const rightParsed = tryParseJson(target.bodyStr || '');
    const bothJson = leftParsed.ok && rightParsed.ok;

    const leftFormatted = bothJson
      ? JSON.stringify(
          ignoreVolatile ? stripVolatileKeys(leftParsed.value) : leftParsed.value,
          null,
          2
        )
      : baseline.bodyStr || '';
    const rightFormatted = bothJson
      ? JSON.stringify(
          ignoreVolatile ? stripVolatileKeys(rightParsed.value) : rightParsed.value,
          null,
          2
        )
      : target.bodyStr || '';

    const lineDiff = computeSideBySideLineDiff(leftFormatted, rightFormatted);
    const jsonDiff = bothJson
      ? computeJsonStructuralDiff(leftParsed.value, rightParsed.value, { ignoreVolatile })
      : null;

    return { bothJson, lineDiff, jsonDiff };
  }, [baseline, target, ignoreVolatile]);

  if (savedResponses.length === 0) {
    return (
      <div className="apt-resp-empty">
        <p>Save a response snapshot to enable side-by-side diffing</p>
        <span className="apt-hint">
          Send a request and click <strong>Save</strong> to capture a baseline snapshot, then compare any future response against it to catch regressions.
        </span>
        {currentResponse && !currentResponse.error && onSaveCurrent && (
          <button
            type="button"
            className="apt-copy-btn"
            style={{ marginTop: 10 }}
            onClick={onSaveCurrent}
          >
            + Save Current Response as Baseline
          </button>
        )}
      </div>
    );
  }

  if (!baseline || !target) {
    return (
      <div className="apt-resp-empty">
        <p>Send a request (or choose a second saved snapshot) to compare against &ldquo;{baseline?.name || savedResponses[0]?.name}&rdquo;</p>
        {savedResponses.length >= 2 && (
          <button
            type="button"
            className="apt-copy-btn"
            style={{ marginTop: 8 }}
            onClick={() => setTargetId(savedResponses[1].id)}
          >
            Compare Latest 2 Saved Snapshots
          </button>
        )}
      </div>
    );
  }

  const timeDelta = (target.time || 0) - (baseline.time || 0);
  const sizeDelta = (target.size || 0) - (baseline.size || 0);
  const statusChanged = baseline.status !== target.status;

  const visibleRows = diffComputation
    ? onlyChanges
      ? diffComputation.lineDiff.rows.filter((r) => r.type !== 'equal')
      : diffComputation.lineDiff.rows
    : [];

  const handleCopyReport = () => {
    if (!diffComputation) return;
    const md = buildDiffMarkdownReport({
      method,
      url,
      baselineLabel: baseline.name,
      targetLabel: targetId === '__current__' ? 'Current Response' : target.name,
      baseline,
      target,
      jsonDiff: diffComputation.jsonDiff,
      lineDiffStats: diffComputation.lineDiff.stats,
    });
    navigator.clipboard.writeText(md);
    onCopyToast?.('Diff report (Markdown) copied to clipboard');
  };

  return (
    <div className="apt-diff">
      {/* Toolbar */}
      <div className="apt-diff-toolbar">
        <div className="apt-diff-pickers">
          <label className="apt-diff-picker">
            <span>Baseline</span>
            <select
              aria-label="Baseline snapshot"
              value={baseline?.id || ''}
              onChange={(e) => setBaselineId(e.target.value)}
            >
              {savedResponses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.status})
                </option>
              ))}
            </select>
          </label>
          <span className="apt-diff-vs">vs</span>
          <label className="apt-diff-picker">
            <span>Target</span>
            <select
              aria-label="Target response"
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
            >
              {currentResponse && (
                <option value="__current__">
                  Current Response ({currentResponse.status})
                </option>
              )}
              {savedResponses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.status})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="apt-diff-controls">
          <div className="apt-diff-seg">
            <button
              type="button"
              className={`apt-diff-seg-btn ${viewMode === 'side-by-side' ? 'active' : ''}`}
              onClick={() => setViewMode('side-by-side')}
            >
              Side-by-Side
            </button>
            <button
              type="button"
              className={`apt-diff-seg-btn ${viewMode === 'json' ? 'active' : ''}`}
              disabled={!diffComputation?.bothJson}
              onClick={() => setViewMode('json')}
              title={diffComputation?.bothJson ? 'Structured JSON field changes' : 'Available when both responses are JSON'}
            >
              JSON Fields
              {diffComputation?.jsonDiff && (
                <span className="apt-diff-count">{diffComputation.jsonDiff.stats.total}</span>
              )}
            </button>
          </div>

          <label className="apt-diff-check">
            <input
              type="checkbox"
              checked={onlyChanges}
              onChange={(e) => setOnlyChanges(e.target.checked)}
            />
            Only changes
          </label>

          {diffComputation?.bothJson && (
            <label
              className="apt-diff-check"
              title="Ignore volatile fields like timestamp, createdAt, updatedAt, requestId, traceId"
            >
              <input
                type="checkbox"
                checked={ignoreVolatile}
                onChange={(e) => setIgnoreVolatile(e.target.checked)}
              />
              Ignore timestamps/IDs
            </label>
          )}

          <button type="button" className="apt-copy-btn" onClick={handleCopyReport}>
            Copy MD Report
          </button>
        </div>
      </div>

      {/* Summary strip */}
      {diffComputation && (
        <div className="apt-diff-summary">
          <span className={`apt-diff-pill ${statusChanged ? 'apt-diff-pill--warn' : 'apt-diff-pill--ok'}`}>
            Status: {baseline.status} → {target.status}
          </span>
          <span
            className={`apt-diff-pill ${
              timeDelta > 100 ? 'apt-diff-pill--warn' : timeDelta < -50 ? 'apt-diff-pill--ok' : ''
            }`}
          >
            Latency: {baseline.time || 0}ms → {target.time || 0}ms ({timeDelta >= 0 ? `+${timeDelta}` : timeDelta}ms)
          </span>
          <span className="apt-diff-pill">
            Size: {formatBytes(baseline.size || 0)} → {formatBytes(target.size || 0)} ({sizeDelta >= 0 ? `+${formatBytes(sizeDelta)}` : formatBytes(sizeDelta)})
          </span>
          <div className="apt-diff-stats">
            {diffComputation.lineDiff.stats.totalChanges === 0 ? (
              <span className="apt-diff-identical">✓ Bodies are identical</span>
            ) : (
              <>
                <span className="apt-diff-stat apt-diff-stat--add">
                  +{diffComputation.lineDiff.stats.added} added
                </span>
                <span className="apt-diff-stat apt-diff-stat--rem">
                  -{diffComputation.lineDiff.stats.removed} removed
                </span>
                <span className="apt-diff-stat apt-diff-stat--chg">
                  ~{diffComputation.lineDiff.stats.changed} modified
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Side-by-side line diff */}
      {viewMode === 'side-by-side' && diffComputation && (
        <div className="apt-diff-split">
          <div className="apt-diff-col-hdrs">
            <div className="apt-diff-col-hdr">Baseline: {baseline.name}</div>
            <div className="apt-diff-col-hdr">
              Target: {targetId === '__current__' ? 'Current Response' : target.name}
            </div>
          </div>

          {visibleRows.length === 0 ? (
            <div className="apt-diff-zero">No differences found between these responses.</div>
          ) : (
            <div className="apt-diff-rows" role="region" aria-label="Side-by-side response diff">
              {visibleRows.map((row, idx) => (
                <div key={idx} className={`apt-diff-row apt-diff-row--${row.type}`}>
                  <div className={`apt-diff-cell apt-diff-cell--left apt-diff-cell--${row.type}`}>
                    <span className="apt-diff-ln">{row.leftLineNo ?? ''}</span>
                    <span className="apt-diff-marker">
                      {row.type === 'removed' ? '−' : row.type === 'changed' ? '~' : ' '}
                    </span>
                    <pre className="apt-diff-code">{row.leftText}</pre>
                  </div>
                  <div className={`apt-diff-cell apt-diff-cell--right apt-diff-cell--${row.type}`}>
                    <span className="apt-diff-ln">{row.rightLineNo ?? ''}</span>
                    <span className="apt-diff-marker">
                      {row.type === 'added' ? '+' : row.type === 'changed' ? '~' : ' '}
                    </span>
                    <pre className="apt-diff-code">{row.rightText}</pre>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Structured JSON path diff */}
      {viewMode === 'json' && diffComputation?.jsonDiff && (
        <div className="apt-diff-json-wrap">
          {diffComputation.jsonDiff.changes.length === 0 ? (
            <div className="apt-diff-zero">
              ✓ No JSON structural differences{ignoreVolatile ? ' (ignoring volatile timestamps/IDs)' : ''}.
            </div>
          ) : (
            <table className="apt-diff-json-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>JSON Path</th>
                  <th>Baseline</th>
                  <th>Current</th>
                </tr>
              </thead>
              <tbody>
                {diffComputation.jsonDiff.changes.map((c, idx) => (
                  <tr key={idx} className={`apt-diff-jrow apt-diff-jrow--${c.type}`}>
                    <td>
                      <span className={`apt-diff-jbadge apt-diff-jbadge--${c.type}`}>
                        {c.type}
                      </span>
                    </td>
                    <td className="apt-diff-jpath">{c.path}</td>
                    <td className="apt-diff-jval apt-diff-jval--old">{formatDiffValue(c.before)}</td>
                    <td className="apt-diff-jval apt-diff-jval--new">{formatDiffValue(c.after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
