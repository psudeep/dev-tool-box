import { repairJson } from '../src/utils/jsonRepair.js';
import { computeJsonStructuralDiff } from '../src/utils/responseDiff.js';
import { parseJwtMeta } from '../src/utils/jwtDetect.js';
import { renderMcpGuideHtml } from './mcpGuideHtml.js';

const SERVER_NAME = 'dev-toolbox-mcp';
const SERVER_VERSION = '1.0.5';
const SUPPORTED_PROTOCOL_VERSIONS = ['2025-03-26', '2024-11-05'];

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Authorization',
};

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function sortObjectKeysDeep(val) {
  if (Array.isArray(val)) return val.map(sortObjectKeysDeep);
  if (val && typeof val === 'object') {
    const out = {};
    Object.keys(val)
      .sort()
      .forEach((k) => {
        out[k] = sortObjectKeysDeep(val[k]);
      });
    return out;
  }
  return val;
}

function encodeBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

function decodeBase64Utf8(b64) {
  const normalized = b64.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function tokenizeCurl(raw) {
  const cleaned = String(raw || '').replace(/\\\r?\n/g, ' ').trim();
  const tokens = [];
  let cur = '';
  let quote = null;
  let escaped = false;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (escaped) {
      cur += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (cur) {
        tokens.push(cur);
        cur = '';
      }
      continue;
    }
    cur += ch;
  }
  if (cur) tokens.push(cur);
  return tokens;
}

function parseCurlForMcp(curlCommand) {
  const tokens = tokenizeCurl(curlCommand);
  let method = '';
  let url = '';
  const headers = {};
  const dataParts = [];

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (i === 0 && t.toLowerCase() === 'curl') continue;
    if ((t === '-X' || t === '--request') && tokens[i + 1]) {
      method = tokens[++i].toUpperCase();
    } else if ((t === '-H' || t === '--header') && tokens[i + 1]) {
      const h = tokens[++i];
      const idx = h.indexOf(':');
      if (idx > 0) headers[h.slice(0, idx).trim()] = h.slice(idx + 1).trim();
    } else if (
      ['-d', '--data', '--data-raw', '--data-binary', '--data-urlencode'].includes(t) &&
      tokens[i + 1]
    ) {
      dataParts.push(tokens[++i]);
    } else if ((t === '-u' || t === '--user') && tokens[i + 1]) {
      headers.Authorization = `Basic ${encodeBase64Utf8(tokens[++i])}`;
    } else if (/^https?:\/\//i.test(t) && !url) {
      url = t;
    }
  }

  const body = dataParts.join('&');
  const finalMethod = method || (body ? 'POST' : 'GET');
  return { method: finalMethod, url, headers, body };
}

function convertCurlCode(curlCommand, target = 'fetch') {
  const parsed = parseCurlForMcp(curlCommand);
  if (!parsed.url) {
    throw new Error('Could not find an http(s):// URL in the cURL command.');
  }

  const hasHeaders = Object.keys(parsed.headers).length > 0;
  const hasBody = Boolean(parsed.body);
  const t = String(target || 'fetch').toLowerCase();

  if (t === 'axios') {
    const cfg = {
      method: parsed.method.toLowerCase(),
      url: parsed.url,
      ...(hasHeaders ? { headers: parsed.headers } : {}),
      ...(hasBody ? { data: parsed.body } : {}),
    };
    return `import axios from 'axios';\n\nconst response = await axios(${JSON.stringify(cfg, null, 2)});\nconsole.log(response.data);`;
  }

  if (t === 'python') {
    const lines = ['import requests', ''];
    if (hasHeaders) lines.push(`headers = ${JSON.stringify(parsed.headers, null, 2)}`);
    if (hasBody) lines.push(`data = ${JSON.stringify(parsed.body)}`);
    const args = [JSON.stringify(parsed.url)];
    if (hasHeaders) args.push('headers=headers');
    if (hasBody) args.push('data=data');
    lines.push(`response = requests.${parsed.method.toLowerCase()}(${args.join(', ')})`);
    lines.push('print(response.status_code, response.text)');
    return lines.join('\n');
  }

  if (t === 'xhr') {
    const lines = [
      'const xhr = new XMLHttpRequest();',
      `xhr.open(${JSON.stringify(parsed.method)}, ${JSON.stringify(parsed.url)});`,
    ];
    Object.entries(parsed.headers).forEach(([k, v]) => {
      lines.push(`xhr.setRequestHeader(${JSON.stringify(k)}, ${JSON.stringify(v)});`);
    });
    lines.push('xhr.onload = () => console.log(xhr.status, xhr.responseText);');
    lines.push(hasBody ? `xhr.send(${JSON.stringify(parsed.body)});` : 'xhr.send();');
    return lines.join('\n');
  }

  // Default: fetch
  const opts = {
    method: parsed.method,
    ...(hasHeaders ? { headers: parsed.headers } : {}),
    ...(hasBody ? { body: parsed.body } : {}),
  };
  return `const response = await fetch(${JSON.stringify(parsed.url)}, ${JSON.stringify(opts, null, 2)});\nconst data = await response.json();\nconsole.log(data);`;
}

function parseHexColor(hex) {
  const clean = String(hex || '').trim().replace(/^#/, '');
  let expanded = clean;
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    expanded = clean.split('').map((c) => c + c).join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) {
    throw new Error(`Invalid HEX color "${hex}". Expected #RGB or #RRGGBB.`);
  }
  const r = parseInt(expanded.slice(0, 2), 16);
  const g = parseInt(expanded.slice(2, 4), 16);
  const b = parseInt(expanded.slice(4, 6), 16);
  return { hex: `#${expanded.toLowerCase()}`, r, g, b };
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
  }
  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

function relativeLuminance({ r, g, b }) {
  const lin = [r, g, b].map((c) => {
    const srgb = c / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export const MCP_TOOLS = [
  {
    name: 'json_repair_and_format',
    description:
      'Repair broken/non-standard JSON (single quotes, unquoted keys, Python True/False/None, trailing commas, comments, backslash-escaped/stringified JSON) and format, minify, or sort keys.',
    inputSchema: {
      type: 'object',
      properties: {
        input: { type: 'string', description: 'Raw or broken JSON string to repair/format.' },
        mode: {
          type: 'string',
          enum: ['format', 'minify', 'sort'],
          description: 'Output mode: format (default), minify, or sort (alphabetical keys).',
        },
        indent: { type: 'number', description: 'Spaces for indentation (default 2).' },
      },
      required: ['input'],
    },
  },
  {
    name: 'jwt_decode',
    description:
      'Decode a JWT (JSON Web Token) header and payload with UTF-8 support, human-readable iat/exp timestamps, and live expiration check.',
    inputSchema: {
      type: 'object',
      properties: {
        token: { type: 'string', description: 'JWT string (with or without leading "Bearer ").' },
      },
      required: ['token'],
    },
  },
  {
    name: 'base64_codec',
    description: 'UTF-8 safe Base64 encode or decode (supports standard and URL-safe Base64).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['encode', 'decode'], description: 'encode or decode.' },
        input: { type: 'string', description: 'Plain text (encode) or Base64 string (decode).' },
      },
      required: ['action', 'input'],
    },
  },
  {
    name: 'curl_convert',
    description: 'Convert a cURL command into clean Fetch, Axios, Python (requests), or XHR code.',
    inputSchema: {
      type: 'object',
      properties: {
        curl: { type: 'string', description: 'Single-line or multi-line cURL command.' },
        target: {
          type: 'string',
          enum: ['fetch', 'axios', 'python', 'xhr'],
          description: 'Target code format (default: fetch).',
        },
      },
      required: ['curl'],
    },
  },
  {
    name: 'regex_test',
    description: 'Test a regular expression against sample text and inspect matches, positions, and capture groups.',
    inputSchema: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Regular expression pattern (without surrounding slashes).' },
        flags: { type: 'string', description: 'Regex flags, e.g. "gi" (default "g").' },
        text: { type: 'string', description: 'Input text to match against.' },
      },
      required: ['pattern', 'text'],
    },
  },
  {
    name: 'color_contrast_check',
    description: 'Convert HEX colors to RGB/HSL and compute WCAG 2.1 AA/AAA contrast ratio against a background color.',
    inputSchema: {
      type: 'object',
      properties: {
        foreground: { type: 'string', description: 'Foreground HEX color (e.g. #e8955f).' },
        background: { type: 'string', description: 'Background HEX color (default: #0f1117).' },
      },
      required: ['foreground'],
    },
  },
  {
    name: 'response_diff',
    description:
      'Structurally diff two JSON API responses (baseline vs current) with exact JSON paths and optional volatile field filtering (timestamps, requestId, traceId).',
    inputSchema: {
      type: 'object',
      properties: {
        baseline: { type: 'string', description: 'Baseline JSON string.' },
        current: { type: 'string', description: 'Current JSON string.' },
        ignoreVolatile: {
          type: 'boolean',
          description: 'Ignore volatile fields like timestamp, createdAt, requestId, traceId.',
        },
      },
      required: ['baseline', 'current'],
    },
  },
];

export function executeMcpTool(name, args = {}) {
  switch (name) {
    case 'json_repair_and_format': {
      if (typeof args.input !== 'string' || !args.input.trim()) {
        throw new Error('Argument "input" must be a non-empty string.');
      }
      const repaired = repairJson(args.input);
      if (!repaired.ok) {
        throw new Error(repaired.error || 'Unable to parse or repair JSON.');
      }
      const mode = args.mode || 'format';
      const indent = Number.isFinite(args.indent) ? Math.max(0, Math.min(8, args.indent)) : 2;
      const value = mode === 'sort' ? sortObjectKeysDeep(repaired.parsed) : repaired.parsed;
      const formatted = mode === 'minify' ? JSON.stringify(value) : JSON.stringify(value, null, indent);
      return {
        formatted,
        wasRepaired: Boolean(repaired.repaired),
        fixes: repaired.fixes || [],
      };
    }

    case 'jwt_decode': {
      if (typeof args.token !== 'string' || !args.token.trim()) {
        throw new Error('Argument "token" must be a non-empty JWT string.');
      }
      const meta = parseJwtMeta(args.token);
      if (!meta) {
        throw new Error('Invalid JWT: expected 3 dot-separated Base64URL segments with JSON header & payload.');
      }
      return {
        alg: meta.alg,
        typ: meta.typ,
        subject: meta.subject,
        isExpired: meta.isExpired,
        expiresInText: meta.expiresInText,
        header: meta.header,
        payload: meta.payload,
      };
    }

    case 'base64_codec': {
      if (typeof args.input !== 'string') {
        throw new Error('Argument "input" must be a string.');
      }
      if (args.action === 'encode') {
        return { action: 'encode', result: encodeBase64Utf8(args.input) };
      }
      if (args.action === 'decode') {
        return { action: 'decode', result: decodeBase64Utf8(args.input) };
      }
      throw new Error('Argument "action" must be either "encode" or "decode".');
    }

    case 'curl_convert': {
      if (typeof args.curl !== 'string' || !args.curl.trim()) {
        throw new Error('Argument "curl" must be a non-empty cURL command.');
      }
      const target = args.target || 'fetch';
      const code = convertCurlCode(args.curl, target);
      return { target, code };
    }

    case 'regex_test': {
      if (typeof args.pattern !== 'string' || typeof args.text !== 'string') {
        throw new Error('Arguments "pattern" and "text" must be strings.');
      }
      if (args.pattern.length > 500 || args.text.length > 50000) {
        throw new Error('Pattern or text exceeds safety limits (max 500 pattern chars / 50k text chars).');
      }
      const rawFlags = typeof args.flags === 'string' ? args.flags : 'g';
      const safeFlags = Array.from(new Set(rawFlags.split('').filter((f) => 'gimsuyd'.includes(f)))).join('');
      const re = new RegExp(args.pattern, safeFlags);
      const matches = [];
      if (safeFlags.includes('g')) {
        let m;
        let safety = 0;
        while ((m = re.exec(args.text)) !== null && safety < 200) {
          safety++;
          matches.push({
            match: m[0],
            index: m.index,
            groups: m.slice(1),
            namedGroups: m.groups || null,
          });
          if (m[0] === '') re.lastIndex++;
        }
      } else {
        const m = re.exec(args.text);
        if (m) {
          matches.push({
            match: m[0],
            index: m.index,
            groups: m.slice(1),
            namedGroups: m.groups || null,
          });
        }
      }
      return { pattern: args.pattern, flags: safeFlags, count: matches.length, matches };
    }

    case 'color_contrast_check': {
      const fg = parseHexColor(args.foreground);
      const bg = parseHexColor(args.background || '#0f1117');
      const l1 = relativeLuminance(fg);
      const l2 = relativeLuminance(bg);
      const ratio = +((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2);
      const hsl = rgbToHsl(fg.r, fg.g, fg.b);
      return {
        foreground: {
          hex: fg.hex,
          rgb: `rgb(${fg.r}, ${fg.g}, ${fg.b})`,
          hsl: `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`,
        },
        background: bg.hex,
        contrastRatio: ratio,
        wcag: {
          aaNormal: ratio >= 4.5,
          aaLarge: ratio >= 3.0,
          aaaNormal: ratio >= 7.0,
          aaaLarge: ratio >= 4.5,
        },
      };
    }

    case 'response_diff': {
      let left;
      let right;
      try {
        left = JSON.parse(args.baseline);
        right = JSON.parse(args.current);
      } catch (err) {
        throw new Error(`Both "baseline" and "current" must be valid JSON strings: ${err.message}`);
      }
      return computeJsonStructuralDiff(left, right, {
        ignoreVolatile: Boolean(args.ignoreVolatile),
      });
    }

    default:
      throw new Error(`Unknown tool "${name}".`);
  }
}

function handleJsonRpcSingle(rpc) {
  if (!rpc || typeof rpc !== 'object' || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id: rpc?.id ?? null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
    };
  }

  // Notifications have no id and require no JSON-RPC response body
  if (rpc.id === undefined && rpc.method.startsWith('notifications/')) {
    return null;
  }

  const id = rpc.id ?? null;

  if (rpc.method === 'initialize') {
    const requestedVersion = rpc.params?.protocolVersion;
    const negotiated = SUPPORTED_PROTOCOL_VERSIONS.includes(requestedVersion)
      ? requestedVersion
      : SUPPORTED_PROTOCOL_VERSIONS[0];

    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: negotiated,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: SERVER_NAME,
          version: SERVER_VERSION,
        },
      },
    };
  }

  if (rpc.method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (rpc.method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { tools: MCP_TOOLS },
    };
  }

  if (rpc.method === 'tools/call') {
    const toolName = rpc.params?.name;
    const toolArgs = rpc.params?.arguments || {};
    if (!toolName || !MCP_TOOLS.some((t) => t.name === toolName)) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: `Unknown tool: ${toolName || '(missing name)'}` },
      };
    }

    try {
      const output = executeMcpTool(toolName, toolArgs);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
          structuredContent: output,
          isError: false,
        },
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: `Error: ${err.message}` }],
          isError: true,
        },
      };
    }
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${rpc.method}` },
  };
}

export async function handleMcpRequest(request) {
  const url = new URL(request.url);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method === 'GET') {
    const mcpUrl = `${url.origin}/mcp`;
    const accept = request.headers?.get?.('accept') || '';
    const wantsJson = url.searchParams.get('format') === 'json';

    if (!wantsJson && accept.includes('text/html')) {
      const html = renderMcpGuideHtml({
        mcpUrl,
        appOrigin: url.origin,
        version: SERVER_VERSION,
        tools: MCP_TOOLS,
      });
      return new Response(html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          Vary: 'Accept',
          ...CORS_HEADERS,
        },
      });
    }

    return jsonResponse(
      {
        name: SERVER_NAME,
        version: SERVER_VERSION,
        transport: 'streamable-http',
        protocolVersions: SUPPORTED_PROTOCOL_VERSIONS,
        endpoint: mcpUrl,
        claudeCodeSetup: `claude mcp add --transport http dev-toolbox ${mcpUrl}`,
        codexSetup: `codex mcp add dev-toolbox --url ${mcpUrl}`,
        geminiSetup: `gemini mcp add --transport http dev-toolbox ${mcpUrl}`,
        tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
      },
      200,
      { Vary: 'Accept' }
    );
  }

  if (request.method === 'DELETE') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed. Use POST for MCP JSON-RPC 2.0.' }, 405);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: invalid JSON.' } },
      400
    );
  }

  if (Array.isArray(body)) {
    const responses = body.map(handleJsonRpcSingle).filter(Boolean);
    if (responses.length === 0) {
      return new Response(null, { status: 202, headers: CORS_HEADERS });
    }
    return jsonResponse(responses, 200);
  }

  const single = handleJsonRpcSingle(body);
  if (single === null) {
    return new Response(null, { status: 202, headers: CORS_HEADERS });
  }
  return jsonResponse(single, 200);
}

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/mcp' || url.pathname === '/mcp/') {
      return handleMcpRequest(request);
    }

    if (url.pathname === '/api/health') {
      return jsonResponse({
        ok: true,
        service: 'dev-toolbox',
        version: SERVER_VERSION,
        mcpEndpoint: `${url.origin}/mcp`,
        tools: MCP_TOOLS.map((t) => t.name),
      });
    }

    if (env?.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return jsonResponse({ error: 'Not Found' }, 404);
  },
};

export default worker;
