/**
 * Response Diff utilities for comparing current API responses against Saved Response snapshots.
 * Supports both structured JSON path diffing and aligned side-by-side line diffing.
 */

const VOLATILE_KEYS = new Set([
  'timestamp',
  'createdat',
  'updatedat',
  'created_at',
  'updated_at',
  'requestid',
  'request_id',
  'traceid',
  'trace_id',
  'correlationid',
  'correlation_id',
  'servertime',
  'server_time',
  'date',
  'etag',
]);

export function isVolatileKey(key) {
  return typeof key === 'string' && VOLATILE_KEYS.has(key.toLowerCase());
}

export function tryParseJson(str) {
  if (typeof str !== 'string' || !str.trim()) return { ok: false, value: null };
  try {
    return { ok: true, value: JSON.parse(str) };
  } catch {
    return { ok: false, value: null };
  }
}

export function stripVolatileKeys(value) {
  if (Array.isArray(value)) {
    return value.map(stripVolatileKeys);
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (isVolatileKey(k)) continue;
      out[k] = stripVolatileKeys(v);
    }
    return out;
  }
  return value;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Recursively diff two parsed JSON values into structured path changes.
 */
export function computeJsonStructuralDiff(left, right, options = {}) {
  const { ignoreVolatile = false, maxChanges = 500 } = options;
  const changes = [];

  const push = (entry) => {
    if (changes.length < maxChanges) changes.push(entry);
  };

  const walk = (a, b, path) => {
    if (changes.length >= maxChanges) return;
    if (Object.is(a, b)) return;

    if (Array.isArray(a) && Array.isArray(b)) {
      const len = Math.max(a.length, b.length);
      for (let i = 0; i < len; i++) {
        const itemPath = `${path}[${i}]`;
        if (i >= a.length) {
          push({ path: itemPath, type: 'added', before: undefined, after: b[i] });
        } else if (i >= b.length) {
          push({ path: itemPath, type: 'removed', before: a[i], after: undefined });
        } else {
          walk(a[i], b[i], itemPath);
        }
      }
      return;
    }

    if (isPlainObject(a) && isPlainObject(b)) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      const sortedKeys = Array.from(keys).sort();
      for (const k of sortedKeys) {
        if (ignoreVolatile && isVolatileKey(k)) continue;
        const nextPath = path === '$' ? `$.${k}` : `${path}.${k}`;
        const hasA = Object.prototype.hasOwnProperty.call(a, k);
        const hasB = Object.prototype.hasOwnProperty.call(b, k);
        if (!hasA && hasB) {
          push({ path: nextPath, type: 'added', before: undefined, after: b[k] });
        } else if (hasA && !hasB) {
          push({ path: nextPath, type: 'removed', before: a[k], after: undefined });
        } else {
          walk(a[k], b[k], nextPath);
        }
      }
      return;
    }

    push({ path, type: 'changed', before: a, after: b });
  };

  walk(left, right, '$');

  const stats = { added: 0, removed: 0, changed: 0 };
  changes.forEach((c) => {
    stats[c.type] = (stats[c.type] || 0) + 1;
  });

  return {
    changes,
    stats: { ...stats, total: changes.length },
    truncated: changes.length >= maxChanges,
  };
}

/**
 * Compute an aligned side-by-side line diff between leftStr (baseline) and rightStr (target).
 */
export function computeSideBySideLineDiff(leftStr = '', rightStr = '', options = {}) {
  const { maxLcsLines = 1200 } = options;
  const leftLines = String(leftStr ?? '').split('\n');
  const rightLines = String(rightStr ?? '').split('\n');

  let rawOps = [];

  if (leftLines.length <= maxLcsLines && rightLines.length <= maxLcsLines) {
    // Classic LCS DP on lines
    const n = leftLines.length;
    const m = rightLines.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));

    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        if (leftLines[i] === rightLines[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (leftLines[i] === rightLines[j]) {
        rawOps.push({ op: 'equal', leftLineNo: i + 1, leftText: leftLines[i], rightLineNo: j + 1, rightText: rightLines[j] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        rawOps.push({ op: 'removed', leftLineNo: i + 1, leftText: leftLines[i] });
        i++;
      } else {
        rawOps.push({ op: 'added', rightLineNo: j + 1, rightText: rightLines[j] });
        j++;
      }
    }
    while (i < n) {
      rawOps.push({ op: 'removed', leftLineNo: i + 1, leftText: leftLines[i] });
      i++;
    }
    while (j < m) {
      rawOps.push({ op: 'added', rightLineNo: j + 1, rightText: rightLines[j] });
      j++;
    }
  } else {
    // Linear fallback for huge payloads so UI remains responsive
    const len = Math.max(leftLines.length, rightLines.length);
    for (let i = 0; i < len; i++) {
      const hasL = i < leftLines.length;
      const hasR = i < rightLines.length;
      if (hasL && hasR && leftLines[i] === rightLines[i]) {
        rawOps.push({ op: 'equal', leftLineNo: i + 1, leftText: leftLines[i], rightLineNo: i + 1, rightText: rightLines[i] });
      } else {
        if (hasL) rawOps.push({ op: 'removed', leftLineNo: i + 1, leftText: leftLines[i] });
        if (hasR) rawOps.push({ op: 'added', rightLineNo: i + 1, rightText: rightLines[i] });
      }
    }
  }

  // Pair contiguous removed+added blocks side-by-side as 'changed' rows
  const rows = [];
  const stats = { added: 0, removed: 0, changed: 0, unchanged: 0 };

  let idx = 0;
  while (idx < rawOps.length) {
    if (rawOps[idx].op === 'equal') {
      rows.push({
        type: 'equal',
        leftLineNo: rawOps[idx].leftLineNo,
        leftText: rawOps[idx].leftText,
        rightLineNo: rawOps[idx].rightLineNo,
        rightText: rawOps[idx].rightText,
      });
      stats.unchanged++;
      idx++;
      continue;
    }

    const removedBuf = [];
    const addedBuf = [];
    while (idx < rawOps.length && rawOps[idx].op !== 'equal') {
      if (rawOps[idx].op === 'removed') removedBuf.push(rawOps[idx]);
      else addedBuf.push(rawOps[idx]);
      idx++;
    }

    const pairCount = Math.max(removedBuf.length, addedBuf.length);
    for (let k = 0; k < pairCount; k++) {
      const rem = removedBuf[k];
      const add = addedBuf[k];
      if (rem && add) {
        rows.push({
          type: 'changed',
          leftLineNo: rem.leftLineNo,
          leftText: rem.leftText,
          rightLineNo: add.rightLineNo,
          rightText: add.rightText,
        });
        stats.changed++;
      } else if (rem) {
        rows.push({
          type: 'removed',
          leftLineNo: rem.leftLineNo,
          leftText: rem.leftText,
          rightLineNo: null,
          rightText: '',
        });
        stats.removed++;
      } else if (add) {
        rows.push({
          type: 'added',
          leftLineNo: null,
          leftText: '',
          rightLineNo: add.rightLineNo,
          rightText: add.rightText,
        });
        stats.added++;
      }
    }
  }

  return {
    rows,
    stats: {
      ...stats,
      totalChanges: stats.added + stats.removed + stats.changed,
    },
  };
}

export function formatDiffValue(val) {
  if (val === undefined) return '—';
  if (typeof val === 'string') return JSON.stringify(val);
  try {
    const s = JSON.stringify(val);
    return s.length > 140 ? `${s.slice(0, 137)}...` : s;
  } catch {
    return String(val);
  }
}

export function buildDiffMarkdownReport({
  method,
  url,
  baselineLabel,
  targetLabel,
  baseline,
  target,
  jsonDiff,
  lineDiffStats,
}) {
  const statusSame = baseline?.status === target?.status;
  const timeDelta = (target?.time || 0) - (baseline?.time || 0);
  const sizeDelta = (target?.size || 0) - (baseline?.size || 0);
  const lines = [
    `## API Response Regression Diff`,
    `- **Endpoint:** \`${method || 'GET'} ${url || ''}\``,
    `- **Baseline:** ${baselineLabel} (${baseline?.status ?? '—'} · ${baseline?.time ?? 0}ms)`,
    `- **Current:** ${targetLabel} (${target?.status ?? '—'} · ${target?.time ?? 0}ms)`,
    `- **Status:** ${statusSame ? `Unchanged (${target?.status})` : `Changed (${baseline?.status} → ${target?.status})`}`,
    `- **Latency Delta:** ${timeDelta >= 0 ? `+${timeDelta}` : timeDelta} ms | **Size Delta:** ${sizeDelta >= 0 ? `+${sizeDelta}` : sizeDelta} B`,
    '',
  ];

  if (jsonDiff && jsonDiff.changes.length > 0) {
    lines.push(`### JSON Field Changes (${jsonDiff.stats.total})`);
    lines.push('| Type | JSON Path | Baseline | Current |');
    lines.push('|------|-----------|----------|---------|');
    jsonDiff.changes.slice(0, 40).forEach((c) => {
      const safePath = c.path.replace(/\|/g, '\\|');
      const safeBefore = formatDiffValue(c.before).replace(/\|/g, '\\|');
      const safeAfter = formatDiffValue(c.after).replace(/\|/g, '\\|');
      lines.push(`| ${c.type.toUpperCase()} | \`${safePath}\` | \`${safeBefore}\` | \`${safeAfter}\` |`);
    });
  } else if (lineDiffStats) {
    lines.push(
      `### Line Diff Summary`,
      `- Added: **+${lineDiffStats.added}** | Removed: **-${lineDiffStats.removed}** | Modified: **~${lineDiffStats.changed}**`
    );
  }

  return lines.join('\n');
}
