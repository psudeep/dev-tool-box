/**
 * Safe, token-aware JSON repair utility (no eval / Function).
 * Handles:
 * - Stringified / escaped JSON ("{\"a\":1}", {\"a\":1}, {\\"a\\":1})
 * - Invalid backslash escapes inside strings (Windows paths like C:\users\app, regexes like \d+)
 * - Stray line-continuation backslashes outside strings
 * - Single-quoted keys & values, smart/curly quotes
 * - Unquoted object keys
 * - Python & JS literals (True/False/None/undefined/NaN/Infinity)
 * - Trailing commas and // or /* *\/ comments
 */

function skipWhitespaceAndComments(str, pos) {
  let i = pos;
  const len = str.length;
  while (i < len) {
    if (/\s/.test(str[i])) {
      i++;
    } else if (str[i] === '/' && str[i + 1] === '/') {
      i += 2;
      while (i < len && str[i] !== '\n') i++;
    } else if (str[i] === '/' && str[i + 1] === '*') {
      i += 2;
      while (i < len && !(str[i] === '*' && str[i + 1] === '/')) i++;
      i += 2;
    } else {
      break;
    }
  }
  return i;
}

/**
 * Attempts to decode one layer of backslash-escaped JSON
 * (e.g. {\"a\": \"b\"} or {\\"a\\": \\"b\\"} pasted from logs).
 */
function tryUnescapeBackslashJson(str) {
  const trimmed = str.trim();
  if (!trimmed.includes('\\')) return null;

  // Case A: Exact inner content of a JSON-encoded string (e.g. {\"a\": \"He said \\\"hi\\\"\"})
  const hasEscapedStructuralQuote = /\\["']/.test(trimmed);
  if (hasEscapedStructuralQuote) {
    try {
      // Escape raw control characters so JSON.parse can decode the string layer cleanly
      const wrapped =
        '"' +
        trimmed
          .replace(/\r/g, '\\r')
          .replace(/\n/g, '\\n')
          .replace(/\t/g, '\\t') +
        '"';
      const decoded = JSON.parse(wrapped);
      if (typeof decoded === 'string' && decoded !== trimmed) {
        return decoded;
      }
    } catch {
      // Fall through to gentle structural unescape
    }

    // Case B: Mixed/malformed escaped JSON (e.g. {\"a\": 1, 'b': 2} or unescaped inner quotes)
    const looksEscapedContainer =
      /^[\[{]\s*\\+["']/.test(trimmed) ||
      /\\+["']\s*:\s*/.test(trimmed);

    if (looksEscapedContainer) {
      const gentlyUnescaped = trimmed
        .replace(/\\\\(["'\\])/g, '\\$1')
        .replace(/\\"/g, '"')
        .replace(/\\'/g, "'")
        .replace(/\\r\\n/g, '\n')
        .replace(/\\n/g, '\n')
        .replace(/\\t/g, '\t');

      if (gentlyUnescaped !== trimmed) {
        return gentlyUnescaped;
      }
    }
  }

  return null;
}

function repairTokens(rawInput, inheritedChanges = []) {
  const changes = new Set(inheritedChanges);
  const src = rawInput.trim();
  const len = src.length;
  let out = '';
  let i = 0;

  const readString = (openQuote) => {
    const isSingle = openQuote === "'" || openQuote === '\u2018' || openQuote === '\u2019';
    const isSmart =
      openQuote === '\u2018' ||
      openQuote === '\u2019' ||
      openQuote === '\u201C' ||
      openQuote === '\u201D';
    const closeQuotes = isSingle ? ["'", '\u2019'] : ['"', '\u201D'];

    if (isSingle) changes.add('Converted single quotes to double quotes');
    if (isSmart) changes.add('Normalized smart quotes');

    out += '"';
    i++; // consume opening quote

    while (i < len) {
      const ch = src[i];

      if (closeQuotes.includes(ch)) {
        out += '"';
        i++;
        return;
      }

      if (ch === '\\') {
        if (i + 1 >= len) {
          // Trailing stray backslash before EOF
          out += '\\\\';
          changes.add('Escaped invalid backslashes');
          i++;
          continue;
        }

        const next = src[i + 1];
        if (isSingle && next === "'") {
          // Escaped single quote inside single-quoted string becomes plain '
          out += "'";
          i += 2;
        } else if (next === '"') {
          out += '\\"';
          i += 2;
        } else if (next === 'u') {
          // Only valid JSON \u escape if followed by 4 hex digits
          const hex = src.slice(i + 2, i + 6);
          if (/^[0-9a-fA-F]{4}$/.test(hex)) {
            out += '\\u' + hex;
            i += 6;
          } else {
            out += '\\\\u';
            changes.add('Escaped invalid backslashes');
            i += 2;
          }
        } else if ('\\/bfnrt'.includes(next)) {
          out += '\\' + next;
          i += 2;
        } else {
          // Escape invalid backslash sequence (e.g. Windows paths C:\projects, regex \d \s \w)
          out += '\\\\' + next;
          changes.add('Escaped invalid backslashes');
          i += 2;
        }
        continue;
      }

      if (ch === '"') {
        out += '\\"';
        i++;
        continue;
      }

      if (ch === '\n') {
        out += '\\n';
        i++;
        continue;
      }
      if (ch === '\r') {
        out += '\\r';
        i++;
        continue;
      }
      if (ch === '\t') {
        out += '\\t';
        i++;
        continue;
      }

      out += ch;
      i++;
    }

    // Unclosed string fallback
    out += '"';
  };

  while (i < len) {
    const ch = src[i];

    // Stray / line-continuation backslashes outside strings
    if (ch === '\\') {
      changes.add('Removed stray backslashes');
      if (src[i + 1] === '\r' && src[i + 2] === '\n') {
        i += 3;
      } else if (src[i + 1] === '\n') {
        i += 2;
      } else {
        i++;
      }
      continue;
    }

    // Comments outside strings
    if (ch === '/' && src[i + 1] === '/') {
      changes.add('Removed comments');
      i += 2;
      while (i < len && src[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      changes.add('Removed comments');
      i += 2;
      while (i < len && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    // Strings (single, double, or curly smart quotes)
    if (
      ch === '"' ||
      ch === "'" ||
      ch === '\u2018' ||
      ch === '\u2019' ||
      ch === '\u201C' ||
      ch === '\u201D'
    ) {
      readString(ch);
      continue;
    }

    // Trailing comma before } or ]
    if (ch === ',') {
      const nextIdx = skipWhitespaceAndComments(src, i + 1);
      if (src[nextIdx] === '}' || src[nextIdx] === ']') {
        changes.add('Removed trailing commas');
        i++;
        continue;
      }
      out += ch;
      i++;
      continue;
    }

    // Unquoted keys or Python/JS bareword literals
    if (/[A-Za-z_$]/.test(ch)) {
      let end = i + 1;
      while (end < len && /[A-Za-z0-9_$-]/.test(src[end])) end++;
      const word = src.slice(i, end);
      const nextIdx = skipWhitespaceAndComments(src, end);

      if (src[nextIdx] === ':') {
        out += `"${word}"`;
        changes.add('Quoted unquoted keys');
      } else if (word === 'True') {
        out += 'true';
        changes.add('Converted Python literals (True/False/None)');
      } else if (word === 'False') {
        out += 'false';
        changes.add('Converted Python literals (True/False/None)');
      } else if (word === 'None') {
        out += 'null';
        changes.add('Converted Python literals (True/False/None)');
      } else if (word === 'undefined' || word === 'NaN' || word === 'Infinity') {
        out += 'null';
        changes.add('Replaced non-JSON JS literals with null');
      } else if (word === 'true' || word === 'false' || word === 'null') {
        out += word;
      } else {
        out += `"${word}"`;
        changes.add('Quoted unquoted values');
      }

      i = end;
      continue;
    }

    out += ch;
    i++;
  }

  try {
    const parsed = JSON.parse(out);
    return {
      ok: true,
      parsed,
      fixedJson: out,
      alreadyValid: false,
      changes: Array.from(changes),
    };
  } catch (err) {
    return {
      ok: false,
      error: err.message,
      attempted: out,
      changes: Array.from(changes),
    };
  }
}

export function repairJson(rawInput) {
  if (typeof rawInput !== 'string' || !rawInput.trim()) {
    return { ok: false, error: 'Input is empty', changes: [] };
  }

  // 1. Check if already valid JSON (and detect stringified JSON like "{\"a\":1}")
  try {
    const parsed = JSON.parse(rawInput);

    if (typeof parsed === 'string') {
      let inner = parsed;
      let unwrappedCount = 0;
      while (typeof inner === 'string' && unwrappedCount < 3) {
        const t = inner.trim();
        if (!t.startsWith('{') && !t.startsWith('[')) break;
        try {
          const next = JSON.parse(t);
          inner = next;
          unwrappedCount++;
        } catch {
          const repairedInner = repairTokens(t, ['Unescaped stringified JSON']);
          if (repairedInner.ok && typeof repairedInner.parsed === 'object' && repairedInner.parsed !== null) {
            return repairedInner;
          }
          break;
        }
      }

      if (unwrappedCount > 0 && typeof inner === 'object' && inner !== null) {
        return {
          ok: true,
          parsed: inner,
          fixedJson: JSON.stringify(inner),
          alreadyValid: false,
          changes: ['Unescaped stringified JSON'],
        };
      }
    }

    return {
      ok: true,
      parsed,
      fixedJson: rawInput,
      alreadyValid: true,
      changes: [],
    };
  } catch {
    // Proceed to repair passes
  }

  // 2. If the payload clearly has backslash-escaped structural quotes (e.g. {\"a\": 1} or {\\"a\\": 1}),
  //    unescape those layers FIRST before token repair so double-escaped quotes aren't misread as literal backslashes.
  const trimmed = rawInput.trim();
  const looksEscapedJson =
    /^[\[{]\s*\\+["']/.test(trimmed) ||
    /\\+["']\s*:\s*/.test(trimmed);

  const tryUnescapeLayers = (inputStr) => {
    let candidate = inputStr;
    for (let depth = 0; depth < 3; depth++) {
      const unescaped = tryUnescapeBackslashJson(candidate);
      if (!unescaped) break;

      try {
        const parsed = JSON.parse(unescaped);
        if (typeof parsed === 'string') {
          candidate = parsed;
          continue;
        }
        return {
          ok: true,
          parsed,
          fixedJson: unescaped,
          alreadyValid: false,
          changes: ['Unescaped backslash-escaped JSON'],
        };
      } catch {
        // Keep unescaping if still visibly escaped, otherwise try token repair
        if (/^[\[{]\s*\\+["']/.test(unescaped.trim())) {
          candidate = unescaped;
          continue;
        }
        const repaired = repairTokens(unescaped, ['Unescaped backslash-escaped JSON']);
        if (repaired.ok) {
          return repaired;
        }
        candidate = unescaped;
      }
    }
    return null;
  };

  if (looksEscapedJson) {
    const unescapedRes = tryUnescapeLayers(rawInput);
    if (unescapedRes) return unescapedRes;
  }

  // 3. Direct token repair (handles single quotes, unquoted keys, Python literals, Windows paths, regex escapes)
  const direct = repairTokens(rawInput);
  if (direct.ok) {
    return direct;
  }

  // 4. Fallback unescape pass if direct token repair failed
  if (!looksEscapedJson) {
    const unescapedRes = tryUnescapeLayers(rawInput);
    if (unescapedRes) return unescapedRes;
  }

  return direct;
}
