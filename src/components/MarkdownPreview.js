import React, { useState, useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { markdown } from '@codemirror/lang-markdown';
import { html } from '@codemirror/lang-html';
import { oneDark } from '@codemirror/theme-one-dark';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import MarkdownWithMermaid from './MarkdownWithMermaid';
import { MERMAID_TEMPLATES } from '../utils/collectionReadme';

const SAMPLE_MARKDOWN = `# Dev Toolbox — Markdown Preview

Write **GitHub Flavored Markdown** with live sanitized HTML rendering and export.

## Formatting & Code
- **Bold**, *italic*, ~~strikethrough~~, and \`inline code\`
- [External Link](https://example.com)

\`\`\`javascript
function greet(name) {
  return \`Hello, \${name}!\`;
}
console.log(greet('Developer'));
\`\`\`

## Tables & Task Lists

| Feature | Status | Notes |
|---------|--------|-------|
| GFM Tables | Ready | Aligned columns |
| Sanitization | Ready | Powered by DOMPurify |
| HTML Export | Ready | Standalone file |

- [x] Real-time split view
- [x] Word count & reading time
- [x] Mermaid workflow diagrams
- [ ] Export polished HTML

## Mermaid Workflow Diagram

\`\`\`mermaid
flowchart LR
    Client[Client / QA] --> Auth[POST /auth/token]
    Auth --> API[Protected APIs]
    API --> Resp[200 OK JSON]
\`\`\`

> Tip: Switch between **Split**, **Markdown**, **Preview**, and **HTML Source** modes in the toolbar above.
`;

const MarkdownPreview = () => {
  const [markdownInput, setMarkdownInput] = useState(SAMPLE_MARKDOWN);
  const [previewMode, setPreviewMode] = useState('split');
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [copiedKey, setCopiedKey] = useState('');

  const htmlOutput = useMemo(() => {
    if (!markdownInput.trim()) return '';
    try {
      const rawHtml = marked.parse(markdownInput, { gfm: true, breaks: true });
      return DOMPurify.sanitize(typeof rawHtml === 'string' ? rawHtml : '');
    } catch (err) {
      return DOMPurify.sanitize(`<p>Error converting markdown: ${err.message}</p>`);
    }
  }, [markdownInput]);

  const stats = useMemo(() => {
    const trimmed = markdownInput.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = markdownInput.length;
    const readMin = Math.max(1, Math.ceil(words / 200));
    return { words, chars, readMin };
  }, [markdownInput]);

  const triggerCopy = (text, key) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const exportHtml = () => {
    const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Markdown Export</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 820px; margin: 0 auto; padding: 32px 20px; line-height: 1.7; color: #1f2937; }
    pre { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; overflow-x: auto; }
    code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-family: Menlo, Monaco, monospace; font-size: 0.9em; }
    pre code { background: transparent; padding: 0; }
    table { border-collapse: collapse; width: 100%; margin: 16px 0; }
    th, td { border: 1px solid #e2e8f0; padding: 8px 12px; text-align: left; }
    th { background: #f8fafc; }
    blockquote { border-left: 3px solid #e8955f; margin: 16px 0; padding: 4px 16px; color: #475569; }
  </style>
</head>
<body>
${htmlOutput}
</body>
</html>`;

    const blob = new Blob([fullHtml], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'markdown-export.html';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const previewClass = `md-preview ${isDarkMode ? 'md-preview--dark' : 'md-preview--light'}`;

  return (
    <div className="tool-container">
      <div className="tool-header">
        <div className="tool-header-info">
          <h1 className="tool-title">Markdown Preview</h1>
          <p className="tool-description">
            Write GitHub Flavored Markdown with real-time sanitized preview and HTML export.
          </p>
        </div>
        <div className="tool-header-actions">
          <span className="badge-pill">
            {stats.words} words · {stats.chars} chars · ~{stats.readMin} min read
          </span>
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
              { id: 'split', label: 'Split View' },
              { id: 'markdown', label: 'Markdown' },
              { id: 'preview', label: 'Preview' },
              { id: 'html', label: 'HTML Source' },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                className={`segmented-btn ${previewMode === mode.id ? 'active' : ''}`}
                onClick={() => setPreviewMode(mode.id)}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        <div className="tool-toolbar-group">
          <button
            className="btn btn-secondary btn-sm"
            onClick={() =>
              setMarkdownInput((prev) => `${(prev || '').trimEnd()}\n\n${MERMAID_TEMPLATES.sequence}\n`)
            }
          >
            + Mermaid
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setMarkdownInput(SAMPLE_MARKDOWN)}
          >
            Load Sample
          </button>
          <button
            className={`btn btn-secondary btn-sm ${copiedKey === 'md' ? 'btn-copied' : ''}`}
            onClick={() => triggerCopy(markdownInput, 'md')}
          >
            {copiedKey === 'md' ? '✓ Copied MD' : 'Copy Markdown'}
          </button>
          <button
            className={`btn btn-secondary btn-sm ${copiedKey === 'html' ? 'btn-copied' : ''}`}
            onClick={() => triggerCopy(htmlOutput, 'html')}
          >
            {copiedKey === 'html' ? '✓ Copied HTML' : 'Copy HTML'}
          </button>
          <button className="btn btn-success btn-sm" onClick={exportHtml}>
            Export HTML
          </button>
          <button className="btn btn-danger btn-sm" onClick={() => setMarkdownInput('')}>
            Clear
          </button>
        </div>
      </div>

      {previewMode === 'split' && (
        <div className="split-layout">
          <div className="split-panel">
            <div className="split-panel-header">
              <span>Markdown Input</span>
            </div>
            <div className="split-panel-content">
              <CodeMirror
                value={markdownInput}
                height="520px"
                extensions={[markdown()]}
                onChange={(value) => setMarkdownInput(value)}
                theme={isDarkMode ? oneDark : undefined}
                placeholder="Enter your Markdown here..."
              />
            </div>
          </div>

          <div className="split-panel">
            <div className="split-panel-header">
              <span>HTML &amp; Mermaid Preview</span>
            </div>
            <div className="split-panel-content">
              <div className={previewClass}>
                <MarkdownWithMermaid markdown={markdownInput} />
              </div>
            </div>
          </div>
        </div>
      )}

      {previewMode === 'markdown' && (
        <div className="split-panel">
          <div className="split-panel-header">
            <span>Markdown Input</span>
          </div>
          <div className="split-panel-content">
            <CodeMirror
              value={markdownInput}
              height="600px"
              extensions={[markdown()]}
              onChange={(value) => setMarkdownInput(value)}
              theme={isDarkMode ? oneDark : undefined}
              placeholder="Enter your Markdown here..."
            />
          </div>
        </div>
      )}

      {previewMode === 'preview' && (
        <div className="split-panel">
          <div className="split-panel-header">
            <span>HTML &amp; Mermaid Preview</span>
          </div>
          <div className="split-panel-content">
            <div className={previewClass} style={{ height: '600px' }}>
              <MarkdownWithMermaid markdown={markdownInput} />
            </div>
          </div>
        </div>
      )}

      {previewMode === 'html' && (
        <div className="split-panel">
          <div className="split-panel-header">
            <span>Sanitized HTML Source</span>
          </div>
          <div className="split-panel-content">
            <CodeMirror
              value={htmlOutput}
              height="600px"
              extensions={[html()]}
              theme={isDarkMode ? oneDark : undefined}
              editable={false}
              placeholder="Generated HTML will appear here..."
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default MarkdownPreview;
