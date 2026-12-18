/**
 * Zero-dependency YAML serializer and parser for Dev Toolbox Git Sync.
 * Produces clean, human-readable, diff-friendly YAML (including block scalars for multiline JSON/HTML).
 */

const AMBIGUOUS_SCALAR_RE =
  /^(?:true|false|null|~|yes|no|on|off|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|0x[0-9a-fA-F]+)$/i;

const NEEDS_QUOTE_RE = /[:#[\]{},&*!|>'"%@`?]|^\s|\s$|^[-?]\s|^$/;

function formatScalar(val, indentLevel) {
  if (val === null || val === undefined) return 'null';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'null';

  const str = String(val);

  // Use clean YAML literal block scalar (|-) for multiline strings without control chars
  if (str.includes('\n') && !/[\r\t\x00-\x08\x0b\x0c\x0e-\x1f]/.test(str)) {
    const pad = '  '.repeat(indentLevel + 1);
    const hasTrailingNewline = str.endsWith('\n');
    const body = hasTrailingNewline ? str.slice(0, -1) : str;
    const chomp = hasTrailingNewline ? '|' : '|-';
    const lines = body.split('\n').map((line) => (line === '' ? '' : `${pad}${line}`));
    return `${chomp}\n${lines.join('\n')}`;
  }

  if (AMBIGUOUS_SCALAR_RE.test(str) || NEEDS_QUOTE_RE.test(str) || /[\n\r\t]/.test(str)) {
    return JSON.stringify(str);
  }
  return str;
}

function formatKey(key) {
  const k = String(key);
  if (/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(k) && !AMBIGUOUS_SCALAR_RE.test(k)) {
    return k;
  }
  return JSON.stringify(k);
}

function stringifyNode(val, indentLevel) {
  const pad = '  '.repeat(indentLevel);

  if (val === null || val === undefined || typeof val !== 'object') {
    return formatScalar(val, indentLevel);
  }

  if (Array.isArray(val)) {
    if (val.length === 0) return '[]';
    return val
      .map((item) => {
        if (item === null || item === undefined || typeof item !== 'object') {
          return `${pad}- ${formatScalar(item, indentLevel)}`;
        }
        if (Array.isArray(item)) {
          if (item.length === 0) return `${pad}- []`;
          return `${pad}-\n${stringifyNode(item, indentLevel + 1)}`;
        }
        const entries = Object.entries(item).filter(([, v]) => v !== undefined);
        if (entries.length === 0) return `${pad}- {}`;
        const [firstKey, firstVal] = entries[0];
        const firstLine = renderObjectEntry(firstKey, firstVal, indentLevel + 1, `${pad}- `);
        const rest = entries
          .slice(1)
          .map(([k, v]) => renderObjectEntry(k, v, indentLevel + 1, `${pad}  `));
        return [firstLine, ...rest].join('\n');
      })
      .join('\n');
  }

  const entries = Object.entries(val).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return '{}';
  return entries.map(([k, v]) => renderObjectEntry(k, v, indentLevel, pad)).join('\n');
}

function renderObjectEntry(key, val, indentLevel, prefix) {
  const formattedKey = formatKey(key);
  if (val === null || val === undefined || typeof val !== 'object') {
    return `${prefix}${formattedKey}: ${formatScalar(val, indentLevel)}`;
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return `${prefix}${formattedKey}: []`;
    return `${prefix}${formattedKey}:\n${stringifyNode(val, indentLevel + 1)}`;
  }
  const childEntries = Object.entries(val).filter(([, v]) => v !== undefined);
  if (childEntries.length === 0) return `${prefix}${formattedKey}: {}`;
  return `${prefix}${formattedKey}:\n${stringifyNode(val, indentLevel + 1)}`;
}

function stringifyYaml(value) {
  return `${stringifyNode(value, 0)}\n`;
}

function parseScalarToken(raw) {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === 'null' || trimmed === '~') return null;
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === '[]') return [];
  if (trimmed === '{}') return {};
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  if (/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) return num;
  }
  return trimmed;
}

function splitKeyValue(content) {
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inDouble) {
      escaped = true;
      continue;
    }
    if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === ':' && !inSingle && !inDouble) {
      const next = content[i + 1];
      if (next === undefined || next === ' ' || next === '\t') {
        const rawKey = content.slice(0, i).trim();
        const key =
          rawKey.startsWith('"') && rawKey.endsWith('"')
            ? JSON.parse(rawKey)
            : rawKey.startsWith("'") && rawKey.endsWith("'")
            ? rawKey.slice(1, -1).replace(/''/g, "'")
            : rawKey;
        return { key, rest: content.slice(i + 1).trim() };
      }
    }
  }
  return null;
}

function parseYaml(input) {
  if (typeof input !== 'string' || !input.trim()) return null;

  // Accept JSON directly too (valid YAML 1.2 subset)
  const trimmedAll = input.trim();
  if (trimmedAll.startsWith('{') || trimmedAll.startsWith('[')) {
    try {
      return JSON.parse(trimmedAll);
    } catch {
      // Continue with YAML parser
    }
  }

  const rawLines = input.replace(/\r\n/g, '\n').split('\n');
  let pos = 0;

  const peekMeaningful = () => {
    while (pos < rawLines.length) {
      const line = rawLines[pos];
      const t = line.trim();
      if (t === '' || t.startsWith('#') || t === '---' || t === '...') {
        pos++;
        continue;
      }
      const indent = line.length - line.trimStart().length;
      return { line, indent, content: line.slice(indent) };
    }
    return null;
  };

  const readBlockScalar = (parentIndent, indicator) => {
    const chompStrip = indicator.includes('-');
    const folded = indicator.startsWith('>');
    const blockLines = [];
    let blockIndent = null;

    while (pos < rawLines.length) {
      const line = rawLines[pos];
      if (line.trim() === '') {
        blockLines.push('');
        pos++;
        continue;
      }
      const indent = line.length - line.trimStart().length;
      if (indent <= parentIndent) break;
      if (blockIndent === null) blockIndent = indent;
      blockLines.push(line.slice(Math.min(blockIndent, indent)));
      pos++;
    }

    // Trim trailing empty lines
    while (blockLines.length > 0 && blockLines[blockLines.length - 1] === '') {
      blockLines.pop();
    }

    const joined = folded ? blockLines.join(' ') : blockLines.join('\n');
    return chompStrip ? joined : `${joined}\n`;
  };

  const parseBlock = (minIndent) => {
    const first = peekMeaningful();
    if (!first || first.indent < minIndent) return null;

    const baseIndent = first.indent;

    // Sequence
    if (first.content === '-' || first.content.startsWith('- ')) {
      const arr = [];
      while (true) {
        const cur = peekMeaningful();
        if (!cur || cur.indent !== baseIndent) break;
        if (cur.content !== '-' && !cur.content.startsWith('- ')) break;

        pos++;
        const afterDash = cur.content.length > 1 ? cur.content.slice(2) : '';

        if (!afterDash.trim()) {
          arr.push(parseBlock(baseIndent + 1));
          continue;
        }

        const kv = splitKeyValue(afterDash);
        if (kv) {
          // Inline object starting on the `- key: val` line
          const itemObj = {};
          const childIndent = baseIndent + 2;
          if (kv.rest === '|' || kv.rest === '|-' || kv.rest === '>' || kv.rest === '>-') {
            itemObj[kv.key] = readBlockScalar(baseIndent, kv.rest);
          } else if (kv.rest === '') {
            const next = peekMeaningful();
            itemObj[kv.key] = next && next.indent > baseIndent ? parseBlock(next.indent) : null;
          } else {
            itemObj[kv.key] = parseScalarToken(kv.rest);
          }

          // Parse remaining keys at childIndent
          while (true) {
            const next = peekMeaningful();
            if (!next || next.indent < childIndent) break;
            if (next.indent !== childIndent) break;
            if (next.content === '-' || next.content.startsWith('- ')) break;
            const nextKv = splitKeyValue(next.content);
            if (!nextKv) break;
            pos++;
            if (
              nextKv.rest === '|' ||
              nextKv.rest === '|-' ||
              nextKv.rest === '>' ||
              nextKv.rest === '>-'
            ) {
              itemObj[nextKv.key] = readBlockScalar(childIndent, nextKv.rest);
            } else if (nextKv.rest === '') {
              const nested = peekMeaningful();
              itemObj[nextKv.key] =
                nested && nested.indent > childIndent ? parseBlock(nested.indent) : null;
            } else {
              itemObj[nextKv.key] = parseScalarToken(nextKv.rest);
            }
          }
          arr.push(itemObj);
        } else if (
          afterDash.trim() === '|' ||
          afterDash.trim() === '|-' ||
          afterDash.trim() === '>' ||
          afterDash.trim() === '>-'
        ) {
          arr.push(readBlockScalar(baseIndent, afterDash.trim()));
        } else {
          arr.push(parseScalarToken(afterDash));
        }
      }
      return arr;
    }

    // Mapping
    const kvFirst = splitKeyValue(first.content);
    if (kvFirst) {
      const obj = {};
      while (true) {
        const cur = peekMeaningful();
        if (!cur || cur.indent !== baseIndent) break;
        if (cur.content === '-' || cur.content.startsWith('- ')) break;
        const kv = splitKeyValue(cur.content);
        if (!kv) break;
        pos++;
        if (kv.rest === '|' || kv.rest === '|-' || kv.rest === '>' || kv.rest === '>-') {
          obj[kv.key] = readBlockScalar(baseIndent, kv.rest);
        } else if (kv.rest === '') {
          const next = peekMeaningful();
          obj[kv.key] = next && next.indent > baseIndent ? parseBlock(next.indent) : null;
        } else {
          obj[kv.key] = parseScalarToken(kv.rest);
        }
      }
      return obj;
    }

    pos++;
    return parseScalarToken(first.content);
  };

  return parseBlock(0);
}

module.exports = { stringifyYaml, parseYaml };
