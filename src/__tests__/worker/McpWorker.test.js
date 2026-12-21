import worker, { MCP_TOOLS, executeMcpTool } from '../../../worker/index';

if (typeof global.Response === 'undefined') {
  global.Response = class MockResponse {
    constructor(body, init = {}) {
      this._body = body;
      this.status = init.status ?? 200;
      this.headers = new Map(Object.entries(init.headers || {}));
    }
    async json() {
      return JSON.parse(this._body);
    }
    async text() {
      return String(this._body ?? '');
    }
  };
}

function makeRequest(url, options = {}) {
  const { method = 'GET', body, headers = {} } = options;
  const headerMap = new Map(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)])
  );
  return {
    url,
    method,
    headers: {
      get(key) {
        return headerMap.get(String(key).toLowerCase()) || null;
      },
    },
    async json() {
      if (typeof body === 'string') return JSON.parse(body);
      return body;
    },
  };
}

describe('Cloudflare Worker Streamable HTTP MCP Server (/mcp)', () => {
  const BASE = 'https://dev-tool-box.prashant-sudeep89.workers.dev';

  test('GET /mcp returns discovery JSON for API clients and HTML setup guide for browsers', async () => {
    const res = await worker.fetch(makeRequest(`${BASE}/mcp`, { method: 'GET' }), {});
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.name).toBe('dev-toolbox-mcp');
    expect(data.claudeCodeSetup).toBe(`claude mcp add --transport http dev-toolbox ${BASE}/mcp`);
    expect(data.codexSetup).toBe(`codex mcp add dev-toolbox --url ${BASE}/mcp`);
    expect(data.geminiSetup).toBe(`gemini mcp add --transport http dev-toolbox ${BASE}/mcp`);
    expect(data.tools).toHaveLength(MCP_TOOLS.length);

    const htmlRes = await worker.fetch(
      makeRequest(`${BASE}/mcp`, {
        method: 'GET',
        headers: { Accept: 'text/html,application/xhtml+xml' },
      }),
      {}
    );
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get('Content-Type')).toContain('text/html');
    expect(htmlRes.headers.get('Vary')).toBe('Accept');
    const html = await htmlRes.text();
    expect(html).toContain('Claude Code');
    expect(html).toContain('OpenAI Codex');
    expect(html).toContain('Gemini CLI');
    expect(html).toContain(`claude mcp add --transport http dev-toolbox ${BASE}/mcp`);
    expect(html).toContain(`codex mcp add dev-toolbox --url ${BASE}/mcp`);
    expect(html).toContain(`gemini mcp add --transport http dev-toolbox ${BASE}/mcp`);
    expect(html).toContain('Server Metadata JSON');

    const forcedJsonRes = await worker.fetch(
      makeRequest(`${BASE}/mcp?format=json`, {
        method: 'GET',
        headers: { Accept: 'text/html' },
      }),
      {}
    );
    expect(forcedJsonRes.status).toBe(200);
    expect(forcedJsonRes.headers.get('Content-Type')).toContain('application/json');
    const forcedData = await forcedJsonRes.json();
    expect(forcedData.endpoint).toBe(`${BASE}/mcp`);
  });

  test('OPTIONS /mcp returns 204 CORS preflight and GET /api/health returns ok', async () => {
    const preflight = await worker.fetch(makeRequest(`${BASE}/mcp`, { method: 'OPTIONS' }), {});
    expect(preflight.status).toBe(204);

    const health = await worker.fetch(makeRequest(`${BASE}/api/health`, { method: 'GET' }), {});
    expect(health.status).toBe(200);
    const body = await health.json();
    expect(body.ok).toBe(true);
    expect(body.mcpEndpoint).toBe(`${BASE}/mcp`);
  });

  test('handles MCP initialize, notifications/initialized, ping, and tools/list', async () => {
    const initRes = await worker.fetch(
      makeRequest(`${BASE}/mcp`, {
        method: 'POST',
        body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } },
      }),
      {}
    );
    const initJson = await initRes.json();
    expect(initJson.result.protocolVersion).toBe('2025-03-26');
    expect(initJson.result.serverInfo.name).toBe('dev-toolbox-mcp');

    const notifRes = await worker.fetch(
      makeRequest(`${BASE}/mcp`, {
        method: 'POST',
        body: { jsonrpc: '2.0', method: 'notifications/initialized' },
      }),
      {}
    );
    expect(notifRes.status).toBe(202);

    const listRes = await worker.fetch(
      makeRequest(`${BASE}/mcp`, {
        method: 'POST',
        body: { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      }),
      {}
    );
    const listJson = await listRes.json();
    expect(listJson.result.tools.map((t) => t.name)).toEqual([
      'json_repair_and_format',
      'jwt_decode',
      'base64_codec',
      'curl_convert',
      'regex_test',
      'color_contrast_check',
      'response_diff',
    ]);
  });

  test('executes all 7 MCP tools accurately via tools/call', async () => {
    // 1. json_repair_and_format
    const repaired = executeMcpTool('json_repair_and_format', {
      input: "{'hospitalId': 1, 'active': True, 'note': None}",
      mode: 'sort',
    });
    expect(JSON.parse(repaired.formatted)).toEqual({ active: true, hospitalId: 1, note: null });

    // 2. jwt_decode
    const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const jwt = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: 'dev-1', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
    const decodedJwt = executeMcpTool('jwt_decode', { token: `Bearer ${jwt}` });
    expect(decodedJwt.alg).toBe('HS256');
    expect(decodedJwt.subject).toBe('dev-1');
    expect(decodedJwt.isExpired).toBe(false);

    // 3. base64_codec
    const enc = executeMcpTool('base64_codec', { action: 'encode', input: 'Hello 🚀' });
    const dec = executeMcpTool('base64_codec', { action: 'decode', input: enc.result });
    expect(dec.result).toBe('Hello 🚀');

    // 4. curl_convert
    const converted = executeMcpTool('curl_convert', {
      curl: `curl -X POST 'https://api.example.com/pay' -H 'Authorization: Bearer abc' -d '{"amount":100}'`,
      target: 'python',
    });
    expect(converted.code).toContain('requests.post');
    expect(converted.code).toContain('https://api.example.com/pay');

    // 5. regex_test
    const rx = executeMcpTool('regex_test', {
      pattern: '(?<prefix>ORD)-(?<num>\\d+)',
      flags: 'g',
      text: 'Orders: ORD-101 and ORD-202',
    });
    expect(rx.count).toBe(2);
    expect(rx.matches[0].namedGroups).toEqual({ prefix: 'ORD', num: '101' });

    // 6. color_contrast_check
    const color = executeMcpTool('color_contrast_check', {
      foreground: '#ffffff',
      background: '#0f1117',
    });
    expect(color.contrastRatio).toBeGreaterThan(15);
    expect(color.wcag.aaaNormal).toBe(true);

    // 7. response_diff via full JSON-RPC tools/call
    const diffRes = await worker.fetch(
      makeRequest(`${BASE}/mcp`, {
        method: 'POST',
        body: {
          jsonrpc: '2.0',
          id: 9,
          method: 'tools/call',
          params: {
            name: 'response_diff',
            arguments: {
              baseline: JSON.stringify({ status: 'PENDING', timestamp: '2026-01-01' }),
              current: JSON.stringify({ status: 'PAID', timestamp: '2026-01-02' }),
              ignoreVolatile: true,
            },
          },
        },
      }),
      {}
    );
    const diffJson = await diffRes.json();
    expect(diffJson.result.isError).toBe(false);
    expect(diffJson.result.structuredContent.stats.total).toBe(1);
    expect(diffJson.result.structuredContent.changes[0].path).toBe('$.status');
  });

  test('returns proper JSON-RPC errors and delegates static routes to env.ASSETS', async () => {
    const badJson = await worker.fetch(
      makeRequest(`${BASE}/mcp`, { method: 'POST', body: '{broken' }),
      {}
    );
    expect(badJson.status).toBe(400);

    const unknownTool = await worker.fetch(
      makeRequest(`${BASE}/mcp`, {
        method: 'POST',
        body: { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'nope' } },
      }),
      {}
    );
    expect((await unknownTool.json()).error.code).toBe(-32602);

    const assetFetch = jest.fn(() => Promise.resolve(new Response('<html>app</html>', { status: 200 })));
    const spaRes = await worker.fetch(makeRequest(`${BASE}/api-tester`), { ASSETS: { fetch: assetFetch } });
    expect(spaRes.status).toBe(200);
    expect(assetFetch).toHaveBeenCalledTimes(1);
  });
});
