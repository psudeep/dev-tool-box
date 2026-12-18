import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom';
import CodeMirror from '@uiw/react-codemirror';
import { json } from '@codemirror/lang-json';
import { oneDark } from '@codemirror/theme-one-dark';

function DecoderRouterBridge({ onReceiveJwt, onNavigateReady }) {
  const location = useLocation();
  const navigate = useNavigate();
  const lastTokenRef = useRef(null);

  useEffect(() => {
    onNavigateReady(navigate);
    return () => onNavigateReady(null);
  }, [navigate, onNavigateReady]);

  useEffect(() => {
    const state = location.state;
    if (state?.jwtToken && state.jwtToken !== lastTokenRef.current) {
      lastTokenRef.current = state.jwtToken;
      onReceiveJwt(state.jwtToken, state.sourceLabel || '', state.from || '');
    }
  }, [location.state, onReceiveJwt]);

  return null;
}

const encodeBase64Utf8 = (str) => {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
};

const decodeBase64Utf8 = (b64) => {
  const normalized = b64.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
};

const isLikelyJwt = (str) => {
  const trimmed = str.trim();
  const parts = trimmed.split('.');
  return parts.length === 3 && parts.every((p) => /^[A-Za-z0-9_-]+$/.test(p));
};

const formatEpoch = (sec) => {
  if (typeof sec !== 'number') return null;
  const date = new Date(sec * 1000);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString();
};

const Decoder = () => {
  const inRouter = useInRouterContext();
  const navigateRef = useRef(null);
  const [handoffInfo, setHandoffInfo] = useState(null);
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('base64');
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [jwtParts, setJwtParts] = useState({
    header: '',
    payload: '',
    signature: '',
    meta: null,
  });
  const [copiedKey, setCopiedKey] = useState('');

  const handleNavigateReady = useCallback((navFn) => {
    navigateRef.current = navFn;
  }, []);

  const triggerCopy = (text, key) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const decodeBase64 = (value = input) => {
    try {
      if (!value.trim()) {
        setError('Please enter a Base64 string to decode');
        setOutput('');
        return;
      }
      const decoded = decodeBase64Utf8(value);
      setOutput(decoded);
      setError('');
    } catch {
      setError('Invalid Base64 string');
      setOutput('');
    }
  };

  const encodeBase64 = (value = input) => {
    try {
      const encoded = encodeBase64Utf8(value);
      setOutput(encoded);
      setError('');
    } catch (err) {
      setError(`Error encoding to Base64: ${err.message}`);
      setOutput('');
    }
  };

  const decodeJWT = useCallback((value) => {
    try {
      const trimmed = (value ?? '').trim();
      const parts = trimmed.split('.');
      if (parts.length !== 3) {
        throw new Error('JWT must have 3 dot-separated parts (header.payload.signature)');
      }

      const header = JSON.parse(decodeBase64Utf8(parts[0]));
      const payload = JSON.parse(decodeBase64Utf8(parts[1]));

      const nowSec = Math.floor(Date.now() / 1000);
      const meta = {
        alg: header.alg || 'none',
        iat: formatEpoch(payload.iat),
        nbf: formatEpoch(payload.nbf),
        exp: formatEpoch(payload.exp),
        isExpired: typeof payload.exp === 'number' ? payload.exp < nowSec : null,
      };

      setJwtParts({
        header: JSON.stringify(header, null, 2),
        payload: JSON.stringify(payload, null, 2),
        signature: parts[2],
        meta,
      });

      setOutput(JSON.stringify({ header, payload }, null, 2));
      setError('');
    } catch (err) {
      setError(`Invalid JWT: ${err.message}`);
      setOutput('');
      setJwtParts({ header: '', payload: '', signature: '', meta: null });
    }
  }, []);

  const handleReceiveJwt = useCallback(
    (token, sourceLabel, from) => {
      setActiveTab('jwt');
      setInput(token);
      decodeJWT(token);
      setHandoffInfo({ sourceLabel, from });
    },
    [decodeJWT]
  );

  // Also check sessionStorage handoff for non-state navigations
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('dev-toolbox-jwt-handoff');
      if (raw) {
        sessionStorage.removeItem('dev-toolbox-jwt-handoff');
        const parsed = JSON.parse(raw);
        if (parsed?.jwtToken) {
          handleReceiveJwt(parsed.jwtToken, parsed.sourceLabel || '', parsed.from || '');
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [handleReceiveJwt]);

  const clearAll = () => {
    setInput('');
    setOutput('');
    setError('');
    setJwtParts({ header: '', payload: '', signature: '', meta: null });
  };

  const handleDecode = () => {
    if (activeTab === 'base64') {
      if (isLikelyJwt(input)) {
        setActiveTab('jwt');
        decodeJWT(input);
        return;
      }
      decodeBase64();
    } else {
      decodeJWT(input);
    }
  };

  const loadBase64Sample = () => {
    const sample = 'SGVsbG8gV29ybGQhIPCfkY0=';
    setActiveTab('base64');
    setInput(sample);
    decodeBase64(sample);
  };

  const loadJwtSample = () => {
    const sample =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
    setActiveTab('jwt');
    setInput(sample);
    decodeJWT(sample);
  };

  return (
    <div className="tool-container">
      {inRouter && (
        <DecoderRouterBridge
          onReceiveJwt={handleReceiveJwt}
          onNavigateReady={handleNavigateReady}
        />
      )}
      <div className="tool-header">
        <div className="tool-header-info">
          <h1 className="tool-title">Base64 & JWT Decoder</h1>
          <p className="tool-description">
            UTF-8 safe Base64 encoding/decoding and JWT token inspection with claim timestamps.
          </p>
        </div>
        <div className="tool-header-actions">
          {handoffInfo?.from && navigateRef.current && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => navigateRef.current(handoffInfo.from)}
            >
              ← Back to API Tester
              {handoffInfo.sourceLabel ? ` (${handoffInfo.sourceLabel})` : ''}
            </button>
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
          <div className="segmented" role="tablist">
            <button
              type="button"
              className={`segmented-btn ${activeTab === 'base64' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('base64');
                setError('');
              }}
            >
              Base64
            </button>
            <button
              type="button"
              className={`segmented-btn ${activeTab === 'jwt' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('jwt');
                setError('');
              }}
            >
              JWT Token
            </button>
          </div>

          <button className="btn btn-primary" onClick={handleDecode}>
            Decode
          </button>
          {activeTab === 'base64' && (
            <button className="btn btn-success" onClick={() => encodeBase64()}>
              Encode
            </button>
          )}
        </div>

        <div className="tool-toolbar-group">
          {output && (
            <button
              className={`btn btn-secondary ${copiedKey === 'output' ? 'btn-copied' : ''}`}
              onClick={() => triggerCopy(output, 'output')}
            >
              {copiedKey === 'output' ? '✓ Copied' : 'Copy Result'}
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
            <span>Input {activeTab === 'base64' ? 'Text / Base64' : 'JWT Token'}</span>
          </div>
          <div className="split-panel-content">
            <CodeMirror
              value={input}
              height="420px"
              onChange={(value) => setInput(value)}
              theme={isDarkMode ? oneDark : undefined}
              placeholder={
                activeTab === 'base64'
                  ? 'Paste a Base64 string to decode or plain text to encode...'
                  : 'Paste your JWT token (header.payload.signature)...'
              }
            />
          </div>
        </div>

        <div className="split-panel">
          <div className="split-panel-header">
            <span>{error ? 'Error' : 'Decoded Content'}</span>
            {activeTab === 'jwt' && jwtParts.meta && (
              <div className="d-flex gap-1 align-items-center">
                <span className="badge-pill">alg: {jwtParts.meta.alg}</span>
                {jwtParts.meta.isExpired === true && (
                  <span className="badge-pill badge-pill--err">Expired</span>
                )}
                {jwtParts.meta.isExpired === false && (
                  <span className="badge-pill badge-pill--ok">Active</span>
                )}
              </div>
            )}
          </div>
          <div className="split-panel-content">
            {error ? (
              <div className="result-container error" style={{ margin: '12px' }}>
                {error}
              </div>
            ) : (
              <CodeMirror
                value={output}
                height="420px"
                extensions={activeTab === 'jwt' ? [json()] : []}
                theme={isDarkMode ? oneDark : undefined}
                editable={false}
                placeholder="Decoded content will appear here..."
              />
            )}
          </div>
        </div>
      </div>

      {activeTab === 'jwt' && jwtParts.header && (
        <div className="tool-section">
          <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
            <h3 className="section-title mb-0">JWT Breakdown</h3>
            {jwtParts.meta && (
              <div className="d-flex gap-2 flex-wrap">
                {jwtParts.meta.iat && (
                  <span className="badge-pill">Issued: {jwtParts.meta.iat}</span>
                )}
                {jwtParts.meta.exp && (
                  <span
                    className={`badge-pill ${
                      jwtParts.meta.isExpired ? 'badge-pill--err' : 'badge-pill--ok'
                    }`}
                  >
                    Expires: {jwtParts.meta.exp}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="split-layout" style={{ minHeight: '220px' }}>
            <div className="split-panel">
              <div className="split-panel-header">
                <span>Header</span>
                <button
                  className={`btn btn-ghost btn-sm ${copiedKey === 'hdr' ? 'btn-copied' : ''}`}
                  onClick={() => triggerCopy(jwtParts.header, 'hdr')}
                >
                  {copiedKey === 'hdr' ? '✓ Copied' : 'Copy'}
                </button>
              </div>
              <div className="split-panel-content">
                <CodeMirror
                  value={jwtParts.header}
                  height="200px"
                  extensions={[json()]}
                  theme={isDarkMode ? oneDark : undefined}
                  editable={false}
                />
              </div>
            </div>

            <div className="split-panel">
              <div className="split-panel-header">
                <span>Payload</span>
                <button
                  className={`btn btn-ghost btn-sm ${copiedKey === 'pay' ? 'btn-copied' : ''}`}
                  onClick={() => triggerCopy(jwtParts.payload, 'pay')}
                >
                  {copiedKey === 'pay' ? '✓ Copied' : 'Copy'}
                </button>
              </div>
              <div className="split-panel-content">
                <CodeMirror
                  value={jwtParts.payload}
                  height="200px"
                  extensions={[json()]}
                  theme={isDarkMode ? oneDark : undefined}
                  editable={false}
                />
              </div>
            </div>
          </div>

          <div className="mt-2">
            <div className="section-title">Signature (Base64URL)</div>
            <div className="result-container">{jwtParts.signature}</div>
          </div>
        </div>
      )}

      <div className="samples-bar">
        <span className="samples-label">Samples:</span>
        <button className="btn btn-secondary btn-sm" onClick={loadBase64Sample}>
          Base64 UTF-8
        </button>
        <button className="btn btn-secondary btn-sm" onClick={loadJwtSample}>
          Sample JWT Token
        </button>
      </div>
    </div>
  );
};

export default Decoder;
