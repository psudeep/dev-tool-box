import React, { useState, useEffect, useCallback } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';

const tokenizeCurl = (raw) => {
  const normalized = raw.replace(/\\\r?\n/g, ' ').trim();
  const tokens = [];
  let i = 0;

  while (i < normalized.length) {
    while (i < normalized.length && /\s/.test(normalized[i])) i++;
    if (i >= normalized.length) break;

    let token = '';
    while (i < normalized.length && !/\s/.test(normalized[i])) {
      const ch = normalized[i];
      if (ch === "'" || ch === '"') {
        const quote = ch;
        i++;
        while (i < normalized.length && normalized[i] !== quote) {
          if (quote === '"' && normalized[i] === '\\' && i + 1 < normalized.length) {
            i++;
          }
          token += normalized[i++];
        }
        i++; // skip closing quote
      } else if (ch === '\\' && i + 1 < normalized.length) {
        i++;
        token += normalized[i++];
      } else {
        token += normalized[i++];
      }
    }
    tokens.push(token);
  }

  return tokens;
};

const parseCurl = (curlCommand) => {
  const result = {
    method: null,
    url: '',
    headers: {},
    data: null,
  };

  const tokens = tokenizeCurl(curlCommand);
  let start = 0;
  if (tokens[0] && tokens[0].toLowerCase() === 'curl') {
    start = 1;
  }

  for (let i = start; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === '-X' || tok === '--request') {
      result.method = (tokens[++i] || 'GET').toUpperCase();
    } else if (tok === '-H' || tok === '--header') {
      const header = tokens[++i] || '';
      const sep = header.indexOf(':');
      if (sep > 0) {
        const key = header.slice(0, sep).trim();
        const val = header.slice(sep + 1).trim();
        if (key) result.headers[key] = val;
      }
    } else if (
      tok === '-d' ||
      tok === '--data' ||
      tok === '--data-raw' ||
      tok === '--data-binary' ||
      tok === '--data-urlencode'
    ) {
      const rawData = tokens[++i] ?? '';
      try {
        result.data = JSON.parse(rawData);
      } catch {
        result.data = rawData;
      }
    } else if (tok === '-u' || tok === '--user') {
      const creds = tokens[++i] || '';
      result.headers.Authorization = `Basic ${btoa(creds)}`;
    } else if (tok === '--url') {
      result.url = tokens[++i] || '';
    } else if (
      ['-L', '--location', '--compressed', '-s', '--silent', '-k', '--insecure', '-i', '--include', '-v', '--verbose'].includes(tok)
    ) {
      // flag with no argument
    } else if (!tok.startsWith('-') && !result.url) {
      result.url = tok;
    }
  }

  if (!result.method) {
    result.method = result.data !== null ? 'POST' : 'GET';
  }

  return result;
};

const generateFetch = (parsed) => {
  const options = { method: parsed.method };
  if (Object.keys(parsed.headers).length > 0) {
    options.headers = parsed.headers;
  }
  if (parsed.data !== null) {
    options.body =
      typeof parsed.data === 'string' ? parsed.data : JSON.stringify(parsed.data);
  }

  return `const response = await fetch(${JSON.stringify(parsed.url)}, ${JSON.stringify(
    options,
    null,
    2
  )});
const data = await response.json();
console.log(data);`;
};

const generateAxios = (parsed) => {
  const config = {
    method: parsed.method.toLowerCase(),
    url: parsed.url,
  };
  if (Object.keys(parsed.headers).length > 0) {
    config.headers = parsed.headers;
  }
  if (parsed.data !== null) {
    config.data = parsed.data;
  }

  return `import axios from 'axios';

const { data } = await axios(${JSON.stringify(config, null, 2)});
console.log(data);`;
};

const generateXHR = (parsed) => {
  let code = `const xhr = new XMLHttpRequest();\nxhr.open(${JSON.stringify(
    parsed.method
  )}, ${JSON.stringify(parsed.url)});\n\n`;

  if (Object.keys(parsed.headers).length > 0) {
    Object.entries(parsed.headers).forEach(([key, value]) => {
      code += `xhr.setRequestHeader(${JSON.stringify(key)}, ${JSON.stringify(value)});\n`;
    });
    code += '\n';
  }

  code += `xhr.onload = function () {\n  if (xhr.status >= 200 && xhr.status < 300) {\n    console.log(xhr.responseText);\n  }\n};\n\n`;

  if (parsed.data !== null) {
    const bodyStr =
      typeof parsed.data === 'string' ? parsed.data : JSON.stringify(parsed.data);
    code += `xhr.send(${JSON.stringify(bodyStr)});`;
  } else {
    code += 'xhr.send();';
  }

  return code;
};

const generatePython = (parsed) => {
  const lines = ['import requests', ''];
  lines.push(`url = ${JSON.stringify(parsed.url)}`);

  if (Object.keys(parsed.headers).length > 0) {
    lines.push(`headers = ${JSON.stringify(parsed.headers, null, 4)}`);
  }

  const isJsonObj = parsed.data !== null && typeof parsed.data === 'object';
  if (parsed.data !== null) {
    lines.push(
      isJsonObj
        ? `payload = ${JSON.stringify(parsed.data, null, 4)}`
        : `payload = ${JSON.stringify(parsed.data)}`
    );
  }

  const args = ['url'];
  if (Object.keys(parsed.headers).length > 0) args.push('headers=headers');
  if (parsed.data !== null) args.push(isJsonObj ? 'json=payload' : 'data=payload');

  lines.push('');
  lines.push(`response = requests.${parsed.method.toLowerCase()}(${args.join(', ')})`);
  lines.push('print(response.status_code)');
  lines.push('print(response.text)');
  return lines.join('\n');
};

const CurlConverter = () => {
  const [curlInput, setCurlInput] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [outputFormat, setOutputFormat] = useState('fetch');
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [copied, setCopied] = useState(false);

  const runConversion = useCallback((rawInput, format, showEmptyError = false) => {
    if (!rawInput.trim()) {
      if (showEmptyError) setError('Please enter a cURL command');
      else setError('');
      setOutput('');
      return;
    }

    try {
      const parsed = parseCurl(rawInput);
      if (!parsed.url) {
        setError('Could not find a URL in the cURL command');
        setOutput('');
        return;
      }

      let code = '';
      switch (format) {
        case 'axios':
          code = generateAxios(parsed);
          break;
        case 'xhr':
          code = generateXHR(parsed);
          break;
        case 'python':
          code = generatePython(parsed);
          break;
        case 'fetch':
        default:
          code = generateFetch(parsed);
          break;
      }
      setOutput(code);
      setError('');
    } catch (err) {
      setError(`Error converting cURL: ${err.message}`);
      setOutput('');
    }
  }, []);

  useEffect(() => {
    if (curlInput.trim()) {
      runConversion(curlInput, outputFormat, false);
    } else {
      setOutput('');
      setError('');
    }
  }, [curlInput, outputFormat, runConversion]);

  const clearAll = () => {
    setCurlInput('');
    setOutput('');
    setError('');
  };

  const copyToClipboard = () => {
    if (!output) return;
    navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="tool-container">
      <div className="tool-header">
        <div className="tool-header-info">
          <h1 className="tool-title">cURL to Code Converter</h1>
          <p className="tool-description">
            Convert single-line or multiline cURL commands into Fetch, Axios, XHR, or Python code live.
          </p>
        </div>
        <div className="tool-header-actions">
          <label className="toggle-label">
            <input
              type="checkbox"
              checked={isDarkMode}
              onChange={(e) => setIsDarkMode(e.target.checked)}
            />
            Dark Mode
          </label>
        </div>
      </div>

      <div className="tool-toolbar">
        <div className="tool-toolbar-group">
          <div className="segmented" role="tablist">
            {[
              { id: 'fetch', label: 'Fetch' },
              { id: 'axios', label: 'Axios' },
              { id: 'xhr', label: 'XHR' },
              { id: 'python', label: 'Python' },
            ].map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                className={`segmented-btn ${outputFormat === fmt.id ? 'active' : ''}`}
                onClick={() => setOutputFormat(fmt.id)}
              >
                {fmt.label}
              </button>
            ))}
          </div>

          <button
            className="btn btn-primary"
            onClick={() => runConversion(curlInput, outputFormat, true)}
          >
            Convert
          </button>
        </div>

        <div className="tool-toolbar-group">
          {output && (
            <button
              className={`btn btn-secondary ${copied ? 'btn-copied' : ''}`}
              onClick={copyToClipboard}
            >
              {copied ? '✓ Copied' : 'Copy Code'}
            </button>
          )}
          <button className="btn btn-danger" onClick={clearAll}>
            Clear All
          </button>
        </div>
      </div>

      <div className="split-layout">
        <div className="split-panel">
          <div className="split-panel-header">
            <span>cURL Command</span>
          </div>
          <div className="split-panel-content">
            <CodeMirror
              value={curlInput}
              height="460px"
              onChange={(value) => setCurlInput(value)}
              theme={isDarkMode ? oneDark : undefined}
              placeholder="Paste your cURL command here..."
            />
          </div>
        </div>

        <div className="split-panel">
          <div className="split-panel-header">
            <span>{error ? 'Error' : `${outputFormat.toUpperCase()} Code`}</span>
          </div>
          <div className="split-panel-content">
            {error ? (
              <div className="result-container error" style={{ margin: '12px' }}>
                {error}
              </div>
            ) : (
              <CodeMirror
                value={output}
                height="460px"
                extensions={[javascript()]}
                theme={isDarkMode ? oneDark : undefined}
                editable={false}
                placeholder="Converted code appears automatically..."
              />
            )}
          </div>
        </div>
      </div>

      <div className="samples-bar">
        <span className="samples-label">Samples:</span>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() =>
            setCurlInput('curl -X GET https://jsonplaceholder.typicode.com/posts/1')
          }
        >
          Simple GET
        </button>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() =>
            setCurlInput(
              'curl -X POST https://jsonplaceholder.typicode.com/posts \\\n  -H "Content-Type: application/json" \\\n  -d \'{"title":"foo","body":"bar","userId":1}\''
            )
          }
        >
          Multiline POST JSON
        </button>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() =>
            setCurlInput(
              'curl https://api.github.com/user -H "Authorization: Bearer YOUR_TOKEN" -H "Referer: https://github.com"'
            )
          }
        >
          GET with Auth & Headers
        </button>
      </div>
    </div>
  );
};

export default CurlConverter;
