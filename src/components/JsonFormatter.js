import React, { useState, useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { json } from '@codemirror/lang-json';
import { oneDark } from '@codemirror/theme-one-dark';
import { repairJson } from '../utils/jsonRepair';

const sortObjectKeys = (value) => {
  if (Array.isArray(value)) {
    return value.map(sortObjectKeys);
  }
  if (value !== null && typeof value === 'object') {
    return Object.keys(value)
      .sort()
      .reduce((acc, key) => {
        acc[key] = sortObjectKeys(value[key]);
        return acc;
      }, {});
  }
  return value;
};

const formatBytes = (str) => {
  const bytes = new TextEncoder().encode(str).length;
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
};

const JsonFormatter = () => {
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [indent, setIndent] = useState('2');
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [copied, setCopied] = useState(false);

  const indentValue = indent === 'tab' ? '\t' : Number(indent);

  const liveValidation = useMemo(() => {
    if (!input.trim()) return { state: 'empty', message: '', canRepair: false };
    try {
      JSON.parse(input);
      // Also detect stringified/escaped JSON strings like "{\"a\": 1}"
      const probe = repairJson(input);
      if (probe.ok && !probe.alreadyValid) {
        return {
          state: 'escaped',
          message: 'Escaped / Stringified JSON',
          canRepair: true,
        };
      }
      return { state: 'valid', message: 'Valid JSON', canRepair: false };
    } catch (err) {
      const probe = repairJson(input);
      return {
        state: 'invalid',
        message: err.message,
        canRepair: probe.ok,
      };
    }
  }, [input]);

  const formatJson = () => {
    try {
      const parsed = JSON.parse(input);
      setOutput(JSON.stringify(parsed, null, indentValue));
      setError('');
      setStatusMessage('Formatted JSON');
    } catch (err) {
      setError(`Invalid JSON: ${err.message}`);
      setOutput('');
      setStatusMessage('');
    }
  };

  const fixJson = (applyToInput = false) => {
    const result = repairJson(input);
    if (!result.ok) {
      setError(`Unable to auto-fix JSON: ${result.error}`);
      setOutput('');
      setStatusMessage('');
      return;
    }

    const formatted = JSON.stringify(result.parsed, null, indentValue);
    setOutput(formatted);
    setError('');
    if (applyToInput) {
      setInput(formatted);
    }

    if (result.alreadyValid) {
      setStatusMessage('JSON is already valid — formatted output');
    } else {
      const summary = result.changes.length
        ? `Fixed JSON (${result.changes.join(' · ')})`
        : 'Fixed & formatted JSON';
      setStatusMessage(summary);
    }
  };

  const minifyJson = () => {
    try {
      const parsed = JSON.parse(input);
      setOutput(JSON.stringify(parsed));
      setError('');
      setStatusMessage('Minified JSON');
    } catch (err) {
      setError(`Invalid JSON: ${err.message}`);
      setOutput('');
      setStatusMessage('');
    }
  };

  const sortKeysJson = () => {
    try {
      const parsed = JSON.parse(input);
      const sorted = sortObjectKeys(parsed);
      setOutput(JSON.stringify(sorted, null, indentValue));
      setError('');
      setStatusMessage('Keys sorted alphabetically');
    } catch (err) {
      setError(`Invalid JSON: ${err.message}`);
      setOutput('');
      setStatusMessage('');
    }
  };

  const validateJson = () => {
    try {
      const parsed = JSON.parse(input);
      setError('');
      setStatusMessage('Valid JSON');
      if (!output) {
        setOutput(JSON.stringify(parsed, null, indentValue));
      }
    } catch (err) {
      setError(`Invalid JSON: ${err.message}`);
      setOutput('');
      setStatusMessage('');
    }
  };

  const clearAll = () => {
    setInput('');
    setOutput('');
    setError('');
    setStatusMessage('');
  };

  const copyToClipboard = () => {
    if (!output) return;
    navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const loadSample = (sample, autoFormat = true) => {
    setInput(sample);
    setError('');
    setStatusMessage('');
    if (autoFormat) {
      try {
        setOutput(JSON.stringify(JSON.parse(sample), null, indentValue));
        setStatusMessage('Sample loaded & formatted');
      } catch {
        setOutput('');
      }
    } else {
      setOutput('');
    }
  };

  return (
    <div className="tool-container">
      <div className="tool-header">
        <div className="tool-header-info">
          <h1 className="tool-title">JSON Formatter & Validator</h1>
          <p className="tool-description">
            Format, minify, auto-fix broken JSON (single quotes, unquoted keys, Python dicts, trailing commas), and validate.
          </p>
        </div>
        <div className="tool-header-actions">
          {liveValidation.state === 'valid' && (
            <span className="badge-pill badge-pill--ok">Valid JSON</span>
          )}
          {liveValidation.state === 'escaped' && (
            <span className="badge-pill badge-pill--warn">Escaped JSON</span>
          )}
          {liveValidation.state === 'invalid' && liveValidation.canRepair && (
            <span className="badge-pill badge-pill--warn">Fixable JSON</span>
          )}
          {liveValidation.state === 'invalid' && !liveValidation.canRepair && (
            <span className="badge-pill badge-pill--err">Invalid JSON</span>
          )}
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
          <button className="btn btn-primary" onClick={formatJson}>
            Format JSON
          </button>
          <button
            className="btn btn-secondary"
            style={
              liveValidation.canRepair
                ? {
                    borderColor: 'rgba(232, 149, 95, 0.6)',
                    backgroundColor: 'rgba(232, 149, 95, 0.16)',
                    color: '#ffd5af',
                  }
                : undefined
            }
            onClick={() => fixJson(false)}
            title="Convert single quotes, quote unquoted keys, fix Python True/False/None, strip trailing commas & comments"
          >
            Fix JSON
          </button>
          <button className="btn btn-secondary" onClick={minifyJson}>
            Minify JSON
          </button>
          <button className="btn btn-secondary" onClick={sortKeysJson}>
            Sort Keys
          </button>
          <button className="btn btn-success" onClick={validateJson}>
            Validate JSON
          </button>
        </div>

        <div className="tool-toolbar-group">
          <select
            aria-label="Indentation"
            className="form-control"
            style={{ width: 'auto', padding: '5px 10px', fontSize: '12.5px' }}
            value={indent}
            onChange={(e) => setIndent(e.target.value)}
          >
            <option value="2">2 Spaces</option>
            <option value="4">4 Spaces</option>
            <option value="tab">Tab</option>
          </select>

          {output && (
            <>
              <button
                className="btn btn-secondary"
                onClick={() => setInput(output)}
                title="Replace input with formatted output"
              >
                Use as Input
              </button>
              <button
                className={`btn btn-secondary ${copied ? 'btn-copied' : ''}`}
                onClick={copyToClipboard}
              >
                {copied ? '✓ Copied' : 'Copy Output'}
              </button>
            </>
          )}
          <button className="btn btn-danger" onClick={clearAll}>
            Clear All
          </button>
        </div>
      </div>

      {statusMessage && !error && (
        <div className="alert alert-success">{statusMessage}</div>
      )}

      {(liveValidation.state === 'invalid' || liveValidation.state === 'escaped') &&
        liveValidation.canRepair &&
        !statusMessage && (
          <div className="alert alert-warning justify-content-between">
            <span>
              {liveValidation.state === 'escaped'
                ? 'Detected stringified / backslash-escaped JSON string.'
                : 'Detected non-standard JSON (e.g. single quotes, backslashes, unquoted keys, Python literals, or trailing commas).'}
            </span>
            <button className="btn btn-primary btn-sm" onClick={() => fixJson(false)}>
              Auto-Fix Now
            </button>
          </div>
        )}

      <div className="split-layout">
        <div className="split-panel">
          <div className="split-panel-header">
            <span>Input JSON</span>
            {input && (
              <span className="badge-pill">
                {formatBytes(input)} · {input.split('\n').length} lines
              </span>
            )}
          </div>
          <div className="split-panel-content">
            <CodeMirror
              value={input}
              height="480px"
              extensions={[json()]}
              onChange={(value) => {
                setInput(value);
                setStatusMessage('');
                setError('');
              }}
              theme={isDarkMode ? oneDark : undefined}
              placeholder="Paste standard or broken JSON (single quotes, Python dict, unquoted keys)..."
            />
          </div>
        </div>

        <div className="split-panel">
          <div className="split-panel-header">
            <span>{error ? 'Validation Error' : 'Output JSON'}</span>
            {output && !error && (
              <span className="badge-pill">
                {formatBytes(output)} · {output.split('\n').length} lines
              </span>
            )}
          </div>
          <div className="split-panel-content">
            {error ? (
              <div className="result-container error" style={{ margin: '12px' }}>
                <div>{error}</div>
                {liveValidation.canRepair && (
                  <button
                    className="btn btn-primary btn-sm mt-2"
                    onClick={() => fixJson(false)}
                  >
                    Fix JSON Automatically
                  </button>
                )}
              </div>
            ) : (
              <CodeMirror
                value={output}
                height="480px"
                extensions={[json()]}
                theme={isDarkMode ? oneDark : undefined}
                editable={false}
                placeholder="Formatted or fixed JSON will appear here..."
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
            loadSample(
              '{"name":"John","age":30,"city":"New York","hobbies":["reading","coding","gaming"]}'
            )
          }
        >
          Simple Object
        </button>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() =>
            loadSample(
              '[{"id":1,"name":"Alice","email":"alice@example.com"},{"id":2,"name":"Bob","email":"bob@example.com"}]'
            )
          }
        >
          Array of Objects
        </button>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() =>
            loadSample(
              '{"users":[{"id":1,"profile":{"name":"Alice","preferences":{"theme":"dark","notifications":true}}}],"meta":{"total":1,"page":1}}'
            )
          }
        >
          Complex Nested
        </button>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() =>
            loadSample(
              "{'hospitalLocationId': 1, 'facilityCode': '3', active: True, notes: None, 'items': [{'id': 4691, 'name': 'TELMA 40MG',}],}",
              false
            )
          }
        >
          Broken / Single Quotes
        </button>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() =>
            loadSample(
              '{\\"hospitalLocationId\\": 1, \\"facilityCode\\": \\"3\\", \\"path\\": \\"C:\\\\Users\\\\dev\\\\order.json\\"}',
              false
            )
          }
        >
          Escaped Backslashes
        </button>
      </div>
    </div>
  );
};

export default JsonFormatter;
