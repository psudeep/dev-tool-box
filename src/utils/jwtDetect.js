/**
 * JWT detection & lightweight metadata parsing for ApiTester badges and 1-click Decoder handoff.
 */

const JWT_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;
const JWT_INLINE_RE = /\b(eyJ[A-Za-z0-9_-]{4,}\.eyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,})\b/g;

function decodeBase64UrlUtf8(b64url) {
  const normalized = b64url.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function formatDurationShort(totalSeconds) {
  const abs = Math.abs(Math.round(totalSeconds));
  if (abs < 60) return `${abs}s`;
  const mins = Math.floor(abs / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

/**
 * Strip optional "Bearer " prefix and parse JWT metadata if valid.
 * Returns null if the string is not a valid 3-part JSON Web Token.
 */
export function parseJwtMeta(rawToken, nowMs = Date.now()) {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const cleaned = rawToken.trim().replace(/^Bearer\s+/i, '').trim();
  const parts = cleaned.split('.');
  if (parts.length !== 3 || !parts.every((p) => p.length > 0 && JWT_SEGMENT_RE.test(p))) {
    return null;
  }

  try {
    const header = JSON.parse(decodeBase64UrlUtf8(parts[0]));
    const payload = JSON.parse(decodeBase64UrlUtf8(parts[1]));
    if (!header || typeof header !== 'object' || Array.isArray(header)) return null;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;

    const nowSec = Math.floor(nowMs / 1000);
    const hasExp = typeof payload.exp === 'number' && Number.isFinite(payload.exp);
    const isExpired = hasExp ? payload.exp < nowSec : null;
    const expiresInText = hasExp
      ? isExpired
        ? `expired ${formatDurationShort(nowSec - payload.exp)} ago`
        : `expires in ${formatDurationShort(payload.exp - nowSec)}`
      : null;

    const subject =
      payload.sub ||
      payload.email ||
      payload.username ||
      payload.userId ||
      payload.client_id ||
      payload.iss ||
      null;

    return {
      token: cleaned,
      alg: header.alg || 'none',
      typ: header.typ || 'JWT',
      subject: subject !== null && subject !== undefined ? String(subject) : null,
      exp: hasExp ? payload.exp : null,
      isExpired,
      expiresInText,
      header,
      payload,
    };
  } catch {
    return null;
  }
}

/**
 * Scan response body (JSON tree or raw text) and response headers for valid JWTs.
 * Returns up to `maxResults` unique token entries with source labels (e.g. `$.access_token`).
 */
export function findJwtsInResponse(bodyStr, headers = {}, maxResults = 8, nowMs = Date.now()) {
  const found = [];
  const seenTokens = new Set();

  const pushIfJwt = (candidate, source) => {
    if (found.length >= maxResults || typeof candidate !== 'string') return;
    const meta = parseJwtMeta(candidate, nowMs);
    if (!meta || seenTokens.has(meta.token)) return;
    seenTokens.add(meta.token);
    found.push({ ...meta, source });
  };

  // 1. Scan response headers (Authorization, Set-Cookie, custom token headers)
  if (headers && typeof headers === 'object') {
    for (const [key, val] of Object.entries(headers)) {
      if (found.length >= maxResults) break;
      const strVal = Array.isArray(val) ? val.join('; ') : String(val ?? '');
      // Direct header value (e.g. Authorization: Bearer <jwt>)
      pushIfJwt(strVal, `header:${key}`);
      // Embedded tokens (e.g. Set-Cookie: token=<jwt>; Path=/)
      JWT_INLINE_RE.lastIndex = 0;
      let m;
      while ((m = JWT_INLINE_RE.exec(strVal)) !== null) {
        pushIfJwt(m[1], `header:${key}`);
        if (found.length >= maxResults) break;
      }
    }
  }

  // 2. Scan parsed JSON recursively to capture exact key paths
  if (typeof bodyStr === 'string' && bodyStr.trim()) {
    let parsedJson = null;
    try {
      parsedJson = JSON.parse(bodyStr);
    } catch {
      parsedJson = null;
    }

    if (parsedJson && typeof parsedJson === 'object') {
      const walk = (node, currentPath, depth) => {
        if (found.length >= maxResults || depth > 8 || node === null || node === undefined) return;
        if (typeof node === 'string') {
          if (node.includes('.')) {
            pushIfJwt(node, currentPath);
          }
          return;
        }
        if (Array.isArray(node)) {
          const limit = Math.min(node.length, 50);
          for (let i = 0; i < limit; i++) {
            walk(node[i], `${currentPath}[${i}]`, depth + 1);
            if (found.length >= maxResults) break;
          }
          return;
        }
        if (typeof node === 'object') {
          for (const [k, v] of Object.entries(node)) {
            walk(v, currentPath ? `${currentPath}.${k}` : k, depth + 1);
            if (found.length >= maxResults) break;
          }
        }
      };
      walk(parsedJson, '', 0);
    } else {
      // Raw non-JSON text scan
      JWT_INLINE_RE.lastIndex = 0;
      let m;
      while ((m = JWT_INLINE_RE.exec(bodyStr)) !== null) {
        pushIfJwt(m[1], 'response body');
        if (found.length >= maxResults) break;
      }
    }
  }

  return found;
}
