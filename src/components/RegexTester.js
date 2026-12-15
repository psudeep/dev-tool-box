import React, { useState, useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { oneDark } from '@codemirror/theme-one-dark';

const FLAG_OPTIONS = [
  { flag: 'g', name: 'Global' },
  { flag: 'i', name: 'Ignore Case' },
  { flag: 'm', name: 'Multiline' },
  { flag: 's', name: 'Dot All' },
  { flag: 'u', name: 'Unicode' },
  { flag: 'y', name: 'Sticky' },
];

const RegexTester = () => {
  const [pattern, setPattern] = useState('');
  const [flags, setFlags] = useState('g');
  const [testString, setTestString] = useState('');
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [copied, setCopied] = useState(false);

  const { matches, error, segments } = useMemo(() => {
    if (!pattern) {
      return {
        matches: [],
        error: '',
        segments: testString ? [{ text: testString, isMatch: false }] : [],
      };
    }

    try {
      const regex = new RegExp(pattern, flags);
      const foundMatches = [];
      let match;

      if (flags.includes('g') || flags.includes('y')) {
        while ((match = regex.exec(testString)) !== null) {
          foundMatches.push({
            match: match[0],
            index: match.index,
            groups: match.slice(1),
            namedGroups: match.groups || {},
          });
          if (match.index === regex.lastIndex) {
            regex.lastIndex++;
          }
          // Safety cap to prevent UI freeze on catastrophic patterns
          if (foundMatches.length >= 2000) break;
        }
      } else {
        match = regex.exec(testString);
        if (match) {
          foundMatches.push({
            match: match[0],
            index: match.index,
            groups: match.slice(1),
            namedGroups: match.groups || {},
          });
        }
      }

      // Build safe JSX segments (no innerHTML / XSS, exact offsets for unlimited matches)
      const builtSegments = [];
      let cursor = 0;

      foundMatches.forEach((m, idx) => {
        if (m.index > cursor) {
          builtSegments.push({
            text: testString.slice(cursor, m.index),
            isMatch: false,
            key: `t-${idx}`,
          });
        }
        const end = m.index + m.match.length;
        if (end >= cursor) {
          builtSegments.push({
            text: m.match,
            isMatch: true,
            key: `m-${idx}`,
          });
          cursor = end;
        }
      });

      if (cursor < testString.length) {
        builtSegments.push({
          text: testString.slice(cursor),
          isMatch: false,
          key: 't-end',
        });
      }

      return { matches: foundMatches, error: '', segments: builtSegments };
    } catch (err) {
      return {
        matches: [],
        error: `Invalid regex: ${err.message}`,
        segments: testString ? [{ text: testString, isMatch: false, key: 'raw' }] : [],
      };
    }
  }, [pattern, flags, testString]);

  const clearAll = () => {
    setPattern('');
    setTestString('');
  };

  const copyPattern = () => {
    if (!pattern) return;
    navigator.clipboard.writeText(`/${pattern}/${flags}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleFlagChange = (flag) => {
    setFlags((prev) => (prev.includes(flag) ? prev.replace(flag, '') : prev + flag));
  };

  return (
    <div className="tool-container">
      <div className="tool-header">
        <div className="tool-header-info">
          <h1 className="tool-title">Regex Tester</h1>
          <p className="tool-description">
            Test JavaScript regular expressions live with safe highlighting and capture group inspection.
          </p>
        </div>
        <div className="tool-header-actions">
          {pattern && !error && (
            <span
              className={`badge-pill ${
                matches.length > 0 ? 'badge-pill--ok' : 'badge-pill--warn'
              }`}
            >
              {matches.length} {matches.length === 1 ? 'match' : 'matches'}
            </span>
          )}
          {error && <span className="badge-pill badge-pill--err">Invalid Pattern</span>}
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

      <div className="card mb-3">
        <div className="card-body">
          <div className="d-flex gap-2 align-items-center mb-2 flex-wrap">
            <div style={{ flex: 1, minWidth: '240px', position: 'relative' }}>
              <input
                type="text"
                className="form-control"
                style={{ fontFamily: 'var(--font-mono)', fontSize: '13.5px' }}
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                placeholder="Enter regex pattern (e.g. \b\w+@\w+\.\w+\b)"
              />
            </div>
            <span
              className="badge-pill"
              style={{ fontFamily: 'var(--font-mono)', padding: '6px 10px' }}
            >
              /{pattern || 'pattern'}/{flags}
            </span>
            {pattern && (
              <button
                className={`btn btn-secondary ${copied ? 'btn-copied' : ''}`}
                onClick={copyPattern}
              >
                {copied ? '✓ Copied' : 'Copy Pattern'}
              </button>
            )}
            <button className="btn btn-danger" onClick={clearAll}>
              Clear All
            </button>
          </div>

          <div className="d-flex gap-3 flex-wrap align-items-center">
            <span className="samples-label">Flags:</span>
            {FLAG_OPTIONS.map(({ flag, name }) => (
              <label key={flag} className="toggle-label">
                <input
                  type="checkbox"
                  checked={flags.includes(flag)}
                  onChange={() => handleFlagChange(flag)}
                />
                <code style={{ color: 'var(--accent-warm)', fontWeight: 600 }}>{flag}</code>
                <span>{name}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="split-layout" style={{ minHeight: '380px' }}>
        <div className="split-panel">
          <div className="split-panel-header">
            <span>Test String</span>
          </div>
          <div className="split-panel-content">
            <CodeMirror
              value={testString}
              height="360px"
              onChange={(value) => setTestString(value)}
              theme={isDarkMode ? oneDark : undefined}
              placeholder="Enter text to test against your regex..."
            />
          </div>
        </div>

        <div className="split-panel">
          <div className="split-panel-header">
            <span>Highlighted Matches</span>
            {matches.length > 0 && (
              <span className="badge-pill badge-pill--ok">{matches.length} found</span>
            )}
          </div>
          <div className="split-panel-content">
            <div
              className={`regex-highlight-box ${
                isDarkMode ? 'regex-highlight-box--dark' : 'regex-highlight-box--light'
              }`}
            >
              {segments.length > 0 ? (
                segments.map((seg, i) =>
                  seg.isMatch ? (
                    <mark key={seg.key || i} className="regex-mark">
                      {seg.text || '∅'}
                    </mark>
                  ) : (
                    <React.Fragment key={seg.key || i}>{seg.text}</React.Fragment>
                  )
                )
              ) : (
                <span style={{ color: 'var(--text-muted)' }}>
                  Matches will be highlighted here...
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {matches.length > 0 && (
        <div className="tool-section">
          <h3 className="section-title">
            Match Results ({matches.length} {matches.length === 1 ? 'match' : 'matches'})
          </h3>
          <div className="regex-match-grid">
            {matches.slice(0, 100).map((match, index) => (
              <div key={index} className="regex-match-card">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <strong>Match #{index + 1}</strong>
                  <span className="badge-pill">idx {match.index}</span>
                </div>
                <div className="mb-1">
                  <span className="regex-match-code">{match.match || '(empty match)'}</span>
                </div>
                {match.groups.length > 0 && (
                  <div className="mt-1" style={{ color: 'var(--text-secondary)' }}>
                    {match.groups.map((group, groupIndex) => (
                      <div key={groupIndex}>
                        Group {groupIndex + 1}: <code>{group ?? '(undefined)'}</code>
                      </div>
                    ))}
                  </div>
                )}
                {Object.keys(match.namedGroups).length > 0 && (
                  <div className="mt-1" style={{ color: 'var(--text-secondary)' }}>
                    {Object.entries(match.namedGroups).map(([name, value]) => (
                      <div key={name}>
                        {name}: <code>{value ?? '(undefined)'}</code>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="samples-bar">
        <span className="samples-label">Common Patterns:</span>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setPattern('\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b');
            setTestString('Contact us at john.doe@example.com or support@test.org');
          }}
        >
          Email
        </button>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setPattern('https?:\\/\\/[^\\s]+');
            setTestString('Visit https://www.example.com or http://test.org for more info');
          }}
        >
          URL
        </button>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setPattern('(?<area>\\d{3})-(?<prefix>\\d{3})-(?<line>\\d{4})');
            setTestString('Call me at 123-456-7890 or 555-123-4567');
          }}
        >
          Phone (Named Groups)
        </button>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setPattern('#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})\\b');
            setTestString('Primary color is #e8955f and secondary is #0f1117 or #fff');
          }}
        >
          Hex Color
        </button>
      </div>
    </div>
  );
};

export default RegexTester;
