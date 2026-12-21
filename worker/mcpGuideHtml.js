function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const EXAMPLE_PROMPTS = {
  json_repair_and_format: 'Fix this broken Python dict JSON and sort keys: {\'id\': 1, \'active\': True}',
  jwt_decode: 'Decode this Bearer JWT token and tell me when it expires',
  base64_codec: 'Decode this Base64 UTF-8 string using dev-toolbox',
  curl_convert: 'Convert this cURL command into Python requests code',
  regex_test: 'Test this regex with named groups against these log lines',
  color_contrast_check: 'Check WCAG AA/AAA contrast for #e8955f on #0f1117',
  response_diff: 'Diff these two API responses ignoring timestamps and requestId',
};

export function renderMcpGuideHtml({ mcpUrl, appOrigin, version, tools }) {
  const safeUrl = escapeHtml(mcpUrl);
  const safeOrigin = escapeHtml(appOrigin);

  const claudeCmd = `claude mcp add --transport http dev-toolbox ${mcpUrl}`;
  const claudeJson = JSON.stringify(
    {
      mcpServers: {
        'dev-toolbox': {
          type: 'http',
          url: mcpUrl,
        },
      },
    },
    null,
    2
  );

  const codexCmd = `codex mcp add dev-toolbox --url ${mcpUrl}`;
  const codexToml = `[mcp_servers.dev-toolbox]\nurl = "${mcpUrl}"`;

  const geminiCmd = `gemini mcp add --transport http dev-toolbox ${mcpUrl}`;
  const geminiJson = JSON.stringify(
    {
      mcpServers: {
        'dev-toolbox': {
          httpUrl: mcpUrl,
        },
      },
    },
    null,
    2
  );

  const genericJson = JSON.stringify(
    {
      mcpServers: {
        'dev-toolbox': {
          url: mcpUrl,
        },
      },
    },
    null,
    2
  );

  const curlTestCmd = `curl -s -X POST ${mcpUrl} \\\n  -H "Content-Type: application/json" \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`;

  const rawMetadataJson = JSON.stringify(
    {
      name: 'dev-toolbox-mcp',
      version,
      transport: 'streamable-http',
      endpoint: mcpUrl,
      setup: {
        claudeCode: claudeCmd,
        codex: codexCmd,
        gemini: geminiCmd,
      },
      tools: tools.map((t) => t.name),
    },
    null,
    2
  );

  const toolCardsHtml = tools
    .map(
      (t) => `
      <div class="tool-card">
        <div class="tool-name">${escapeHtml(t.name)}</div>
        <p class="tool-desc">${escapeHtml(t.description)}</p>
        <div class="tool-example">Try: &ldquo;${escapeHtml(EXAMPLE_PROMPTS[t.name] || `Use ${t.name}`)}&rdquo;</div>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Dev Toolbox MCP — Setup Guide for Claude Code, Codex &amp; Gemini</title>
  <style>
    :root {
      --bg: #0f1117;
      --surface: #151821;
      --elevated: #1c202c;
      --border: rgba(255, 255, 255, 0.1);
      --text: #eef1f7;
      --muted: #9ba5bc;
      --dim: #677189;
      --accent: #e8955f;
      --blue: #3b82f6;
      --green: #34d399;
      --purple: #a78bfa;
      --mono: 'SF Mono', 'JetBrains Mono', Menlo, Monaco, Consolas, monospace;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', sans-serif;
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 24px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      position: sticky;
      top: 0;
      z-index: 20;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 700;
      font-size: 15px;
      color: var(--text);
      text-decoration: none;
    }
    .brand-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: var(--green);
      box-shadow: 0 0 10px rgba(52, 211, 153, 0.7);
    }
    .nav-links {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .nav-link {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--muted);
      text-decoration: none;
      padding: 5px 11px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--elevated);
    }
    .nav-link:hover { color: var(--text); border-color: var(--accent); }
    .nav-link--primary {
      background: rgba(232, 149, 95, 0.15);
      border-color: rgba(232, 149, 95, 0.45);
      color: var(--accent);
    }
    .container {
      max-width: 960px;
      margin: 0 auto;
      padding: 32px 20px 64px;
    }
    .hero {
      background: linear-gradient(135deg, rgba(232, 149, 95, 0.08), rgba(59, 130, 246, 0.08));
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 26px 24px;
      margin-bottom: 24px;
    }
    .hero-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 999px;
      background: rgba(52, 211, 153, 0.14);
      border: 1px solid rgba(52, 211, 153, 0.35);
      color: var(--green);
    }
    .pill--purple {
      background: rgba(167, 139, 250, 0.14);
      border-color: rgba(167, 139, 250, 0.35);
      color: #c4b5fd;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 26px;
      letter-spacing: -0.02em;
    }
    .subtitle {
      margin: 0 0 18px;
      color: var(--muted);
      font-size: 14.5px;
    }
    .endpoint-box {
      display: flex;
      align-items: center;
      gap: 10px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px 12px;
      flex-wrap: wrap;
    }
    .endpoint-label {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      color: var(--accent);
      letter-spacing: 0.4px;
    }
    .endpoint-url {
      font-family: var(--mono);
      font-size: 13px;
      color: var(--text);
      flex: 1;
      word-break: break-all;
    }
    .section-title {
      font-size: 17px;
      font-weight: 700;
      margin: 28px 0 12px;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 14px;
    }
    .tab-btn {
      background: var(--surface);
      border: 1px solid var(--border);
      color: var(--muted);
      border-radius: 8px;
      padding: 8px 14px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.14s ease;
    }
    .tab-btn:hover { color: var(--text); border-color: rgba(255, 255, 255, 0.24); }
    .tab-btn.active {
      background: rgba(232, 149, 95, 0.15);
      border-color: var(--accent);
      color: var(--accent);
    }
    .panel {
      display: none;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px;
    }
    .panel.active { display: block; }
    .step {
      margin-bottom: 18px;
    }
    .step:last-child { margin-bottom: 0; }
    .step-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 7px;
    }
    .step-title {
      font-size: 13px;
      font-weight: 700;
      color: var(--text);
    }
    .step-note {
      font-size: 12px;
      color: var(--muted);
      margin: 0 0 8px;
    }
    .code-wrap {
      position: relative;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow: hidden;
    }
    .code-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 10px;
      background: var(--elevated);
      border-bottom: 1px solid var(--border);
      font-family: var(--mono);
      font-size: 11px;
      color: var(--muted);
    }
    pre {
      margin: 0;
      padding: 12px 14px;
      font-family: var(--mono);
      font-size: 12.5px;
      color: #dbe2f0;
      overflow-x: auto;
      line-height: 1.5;
    }
    .copy-btn {
      background: var(--elevated);
      border: 1px solid var(--border);
      color: var(--text);
      font-size: 11.5px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 6px;
      cursor: pointer;
    }
    .copy-btn:hover { border-color: var(--accent); color: var(--accent); }
    .copy-btn.copied { border-color: var(--green); color: var(--green); }
    .tools-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
      gap: 12px;
    }
    .tool-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px 16px;
    }
    .tool-name {
      font-family: var(--mono);
      font-size: 13px;
      font-weight: 700;
      color: var(--accent);
      margin-bottom: 6px;
    }
    .tool-desc {
      margin: 0 0 8px;
      font-size: 12.5px;
      color: var(--muted);
    }
    .tool-example {
      font-size: 11.5px;
      color: #93c5fd;
      background: rgba(59, 130, 246, 0.08);
      border: 1px solid rgba(59, 130, 246, 0.22);
      border-radius: 6px;
      padding: 6px 8px;
    }
    .live-test-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
      flex-wrap: wrap;
    }
    .run-btn {
      background: var(--accent);
      color: #0f1117;
      border: none;
      border-radius: 6px;
      padding: 6px 13px;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
    }
    .run-btn:hover { opacity: 0.92; }
    #live-output {
      display: none;
      margin-top: 12px;
      max-height: 280px;
    }
    code.inline {
      background: var(--elevated);
      color: var(--accent);
      padding: 1px 6px;
      border-radius: 4px;
      font-family: var(--mono);
      font-size: 12px;
    }
  </style>
</head>
<body>
  <header class="topbar">
    <a class="brand" href="${safeOrigin}">
      <span class="brand-dot"></span>
      <span>Dev Toolbox · MCP Server</span>
    </a>
    <nav class="nav-links">
      <a class="nav-link" href="${safeUrl}?format=json">Raw JSON</a>
      <a class="nav-link" href="https://github.com/psudeep/dev-tool-box" target="_blank" rel="noopener noreferrer">GitHub</a>
      <a class="nav-link nav-link--primary" href="${safeOrigin}">Open Web App →</a>
    </nav>
  </header>

  <main class="container">
    <section class="hero">
      <div class="hero-badges">
        <span class="pill">● Live · Streamable HTTP MCP</span>
        <span class="pill pill--purple">v${escapeHtml(version)} · ${tools.length} Tools · Zero Auth Needed</span>
      </div>
      <h1>Use Dev Toolbox Directly Inside Your AI Coding Agent</h1>
      <p class="subtitle">
        Connect this remote MCP endpoint to <strong>Claude Code</strong>, <strong>OpenAI Codex</strong>, <strong>Gemini CLI</strong>, or <strong>Cursor</strong> in 10 seconds to repair broken JSON, decode JWTs, convert cURL, test regexes, check WCAG contrast, and diff API responses.
      </p>
      <div class="endpoint-box">
        <span class="endpoint-label">MCP URL</span>
        <span class="endpoint-url" id="mcp-endpoint-url">${safeUrl}</span>
        <button type="button" class="copy-btn" data-copy="${safeUrl}">Copy URL</button>
      </div>
    </section>

    <h2 class="section-title">1. Quick Setup Guide (Pick Your Client)</h2>

    <div class="tabs" role="tablist">
      <button type="button" class="tab-btn active" role="tab" aria-selected="true" data-tab="claude">Claude Code</button>
      <button type="button" class="tab-btn" role="tab" aria-selected="false" data-tab="codex">OpenAI Codex</button>
      <button type="button" class="tab-btn" role="tab" aria-selected="false" data-tab="gemini">Gemini CLI / Antigravity</button>
      <button type="button" class="tab-btn" role="tab" aria-selected="false" data-tab="json">Cursor / Generic JSON</button>
    </div>

    <!-- Claude Code -->
    <section class="panel active" id="panel-claude">
      <div class="step">
        <div class="step-head"><span class="step-title">Option A — One-line CLI setup (Recommended)</span></div>
        <p class="step-note">Run this in your terminal, then type <code class="inline">/mcp</code> inside Claude Code to confirm all ${tools.length} tools are active.</p>
        <div class="code-wrap">
          <div class="code-bar"><span>Terminal (Claude Code)</span><button type="button" class="copy-btn" data-copy-el="code-claude-cmd">Copy</button></div>
          <pre id="code-claude-cmd">${escapeHtml(claudeCmd)}</pre>
        </div>
      </div>
      <div class="step">
        <div class="step-head"><span class="step-title">Option B — Project config (<code class="inline">.mcp.json</code>)</span></div>
        <div class="code-wrap">
          <div class="code-bar"><span>.mcp.json</span><button type="button" class="copy-btn" data-copy-el="code-claude-json">Copy</button></div>
          <pre id="code-claude-json">${escapeHtml(claudeJson)}</pre>
        </div>
      </div>
    </section>

    <!-- OpenAI Codex -->
    <section class="panel" id="panel-codex">
      <div class="step">
        <div class="step-head"><span class="step-title">Option A — One-line Codex CLI setup</span></div>
        <p class="step-note">Run this in your terminal, then verify with <code class="inline">codex mcp list</code> or <code class="inline">/mcp</code> inside Codex.</p>
        <div class="code-wrap">
          <div class="code-bar"><span>Terminal (Codex CLI)</span><button type="button" class="copy-btn" data-copy-el="code-codex-cmd">Copy</button></div>
          <pre id="code-codex-cmd">${escapeHtml(codexCmd)}</pre>
        </div>
      </div>
      <div class="step">
        <div class="step-head"><span class="step-title">Option B — Manual config (<code class="inline">~/.codex/config.toml</code> or <code class="inline">.codex/config.toml</code>)</span></div>
        <div class="code-wrap">
          <div class="code-bar"><span>~/.codex/config.toml</span><button type="button" class="copy-btn" data-copy-el="code-codex-toml">Copy</button></div>
          <pre id="code-codex-toml">${escapeHtml(codexToml)}</pre>
        </div>
      </div>
    </section>

    <!-- Gemini CLI / Antigravity -->
    <section class="panel" id="panel-gemini">
      <div class="step">
        <div class="step-head"><span class="step-title">Option A — One-line Gemini CLI setup</span></div>
        <p class="step-note">Run this in your terminal, then run <code class="inline">/mcp</code> in Gemini CLI to inspect loaded tools.</p>
        <div class="code-wrap">
          <div class="code-bar"><span>Terminal (Gemini CLI)</span><button type="button" class="copy-btn" data-copy-el="code-gemini-cmd">Copy</button></div>
          <pre id="code-gemini-cmd">${escapeHtml(geminiCmd)}</pre>
        </div>
      </div>
      <div class="step">
        <div class="step-head"><span class="step-title">Option B — Manual config (<code class="inline">~/.gemini/settings.json</code> or <code class="inline">.gemini/settings.json</code>)</span></div>
        <div class="code-wrap">
          <div class="code-bar"><span>~/.gemini/settings.json</span><button type="button" class="copy-btn" data-copy-el="code-gemini-json">Copy</button></div>
          <pre id="code-gemini-json">${escapeHtml(geminiJson)}</pre>
        </div>
      </div>
    </section>

    <!-- Generic JSON / Cursor -->
    <section class="panel" id="panel-json">
      <div class="step">
        <div class="step-head"><span class="step-title">Cursor / Windsurf / Any Streamable HTTP MCP Client</span></div>
        <p class="step-note">Paste this into <code class="inline">.cursor/mcp.json</code> or your editor's MCP configuration file.</p>
        <div class="code-wrap">
          <div class="code-bar"><span>mcp.json</span><button type="button" class="copy-btn" data-copy-el="code-generic-json">Copy</button></div>
          <pre id="code-generic-json">${escapeHtml(genericJson)}</pre>
        </div>
      </div>
    </section>

    <h2 class="section-title">2. Available MCP Tools (${tools.length})</h2>
    <div class="tools-grid">${toolCardsHtml}</div>

    <h2 class="section-title">3. Code &amp; JSON Reference (Test Endpoint Live)</h2>
    <div class="panel active">
      <div class="live-test-row">
        <span class="step-note" style="margin:0;">Test the live JSON-RPC 2.0 endpoint directly from your browser or terminal:</span>
        <button type="button" class="run-btn" id="btn-live-test">▶ Run Live tools/list</button>
      </div>
      <div class="code-wrap" style="margin-bottom:14px;">
        <div class="code-bar"><span>cURL JSON-RPC 2.0 Test</span><button type="button" class="copy-btn" data-copy-el="code-curl-test">Copy</button></div>
        <pre id="code-curl-test">${escapeHtml(curlTestCmd)}</pre>
      </div>
      <div class="code-wrap" id="live-output">
        <div class="code-bar"><span>Live Response from POST /mcp</span><button type="button" class="copy-btn" data-copy-el="live-output-pre">Copy</button></div>
        <pre id="live-output-pre"></pre>
      </div>
      <div class="code-wrap" style="margin-top:14px;">
        <div class="code-bar"><span>Server Metadata JSON (GET /mcp?format=json)</span><button type="button" class="copy-btn" data-copy-el="code-raw-meta">Copy</button></div>
        <pre id="code-raw-meta">${escapeHtml(rawMetadataJson)}</pre>
      </div>
    </div>
  </main>

  <script>
    document.querySelectorAll('.tab-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var target = btn.getAttribute('data-tab');
        document.querySelectorAll('.tab-btn').forEach(function(b) {
          b.classList.remove('active');
          b.setAttribute('aria-selected', 'false');
        });
        document.querySelectorAll('.panel[id^="panel-"]').forEach(function(p) { p.classList.remove('active'); });
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        var panel = document.getElementById('panel-' + target);
        if (panel) panel.classList.add('active');
      });
    });

    function markCopied(btn) {
      var orig = btn.textContent;
      btn.textContent = '✓ Copied';
      btn.classList.add('copied');
      setTimeout(function() {
        btn.textContent = orig;
        btn.classList.remove('copied');
      }, 1600);
    }

    function fallbackCopy(text, btn) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        if (document.execCommand('copy')) {
          markCopied(btn);
        }
      } catch (err) {
        console.warn('Clipboard copy failed:', err);
      }
      document.body.removeChild(ta);
    }

    function copyText(text, btn) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function() {
          markCopied(btn);
        }).catch(function() {
          fallbackCopy(text, btn);
        });
      } else {
        fallbackCopy(text, btn);
      }
    }

    document.querySelectorAll('.copy-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var direct = btn.getAttribute('data-copy');
        var elId = btn.getAttribute('data-copy-el');
        var el = elId ? document.getElementById(elId) : null;
        var text = direct || (el ? el.textContent : '');
        if (text) copyText(text, btn);
      });
    });

    var testBtn = document.getElementById('btn-live-test');
    if (testBtn) {
      testBtn.addEventListener('click', function() {
        var box = document.getElementById('live-output');
        var pre = document.getElementById('live-output-pre');
        var endpointEl = document.getElementById('mcp-endpoint-url');
        var endpointUrl = endpointEl ? endpointEl.textContent.trim() : '/mcp';
        box.style.display = 'block';
        pre.textContent = 'Calling POST /mcp...';
        fetch(endpointUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
        })
        .then(function(r) { return r.json(); })
        .then(function(data) { pre.textContent = JSON.stringify(data, null, 2); })
        .catch(function(err) { pre.textContent = 'Error: ' + err.message; });
      });
    }
  </script>
</body>
</html>`;
}
