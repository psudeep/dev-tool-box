import React, { useEffect, useState, useId } from 'react';
import mermaid from 'mermaid';
import DOMPurify from 'dompurify';

let lastThemeMode = null;

function ensureMermaidInit(isDark) {
  const mode = isDark ? 'dark' : 'default';
  if (lastThemeMode === mode) return;
  lastThemeMode = mode;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: mode,
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', sans-serif",
  });
}

function downloadSvg(svgMarkup, filename = 'workflow-diagram.svg') {
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function MermaidDiagram({ code }) {
  const reactId = useId();
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [showSource, setShowSource] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const trimmed = (code || '').trim();
    if (!trimmed) {
      setSvg('');
      setError('');
      return undefined;
    }

    const themeMode =
      typeof document !== 'undefined'
        ? document.documentElement.getAttribute('data-theme-mode') || 'dark'
        : 'dark';
    ensureMermaidInit(themeMode !== 'light');

    const safeId = `mmd_${reactId.replace(/[^a-zA-Z0-9]/g, '')}_${Date.now().toString(36)}`;

    Promise.resolve()
      .then(() => mermaid.render(safeId, trimmed))
      .then((res) => {
        if (cancelled) return;
        const rawSvg = typeof res === 'string' ? res : res?.svg || '';
        const cleanSvg = DOMPurify.sanitize(rawSvg, {
          USE_PROFILES: { svg: true, svgFilters: true, html: true },
          ADD_TAGS: ['foreignObject'],
        });
        setSvg(cleanSvg);
        setError('');
      })
      .catch((err) => {
        if (cancelled) return;
        setSvg('');
        setError(err?.message || 'Unable to parse Mermaid diagram syntax.');
      });

    return () => {
      cancelled = true;
    };
  }, [code, reactId]);

  const handleCopy = () => {
    navigator.clipboard.writeText(code || '');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="mmd-block" data-testid="mermaid-diagram">
      <div className="mmd-toolbar">
        <span className="mmd-badge">Mermaid Diagram</span>
        <div className="mmd-actions">
          <button
            type="button"
            className="mmd-btn"
            onClick={() => setShowSource((s) => !s)}
          >
            {showSource ? 'Hide Code' : 'View Code'}
          </button>
          <button type="button" className="mmd-btn" onClick={handleCopy}>
            {copied ? '✓ Copied' : 'Copy Code'}
          </button>
          {svg && (
            <button
              type="button"
              className="mmd-btn"
              onClick={() => downloadSvg(svg)}
            >
              Export SVG
            </button>
          )}
        </div>
      </div>

      {error ? (
        <div className="mmd-error">
          <strong>Mermaid syntax issue:</strong> {error}
          <pre className="mmd-src">{code}</pre>
        </div>
      ) : svg ? (
        <div
          className="mmd-canvas"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div className="mmd-loading">Rendering diagram…</div>
      )}

      {showSource && !error && <pre className="mmd-src">{code}</pre>}
    </div>
  );
}
