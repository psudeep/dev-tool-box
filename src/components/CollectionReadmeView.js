import React, { useState, useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { markdown as markdownLang } from '@codemirror/lang-markdown';
import { oneDark } from '@codemirror/theme-one-dark';
import MarkdownWithMermaid from './MarkdownWithMermaid';
import {
  MERMAID_TEMPLATES,
  extractCollectionAuthSummary,
  generateCollectionReadme,
} from '../utils/collectionReadme';
import { countCollectionRequests } from '../utils/collectionTree';

function replaceUrlInMarkdown(md, envLabel, oldUrl, nextUrl) {
  if (!md) return md;
  if (oldUrl && md.includes(oldUrl)) {
    return md.replace(oldUrl, nextUrl);
  }
  const re = new RegExp(`(\\|\\s*\\*\\*${envLabel}[^|]*\\*\\*\\s*\\|\\s*\`)([^\`]*)(\`\\s*\\|)`);
  if (re.test(md)) {
    return md.replace(re, `$1${nextUrl}$3`);
  }
  return md;
}

export default function CollectionReadmeView({
  collection,
  environments = [],
  onUpdateReadme,
  onToast,
}) {
  const [viewMode, setViewMode] = useState('preview'); // 'preview' | 'split' | 'edit'
  const [copiedKey, setCopiedKey] = useState('');

  const readme = useMemo(() => {
    if (collection?.readme && typeof collection.readme.content === 'string') {
      return collection.readme;
    }
    return generateCollectionReadme(collection, environments);
  }, [collection, environments]);

  const authSummary = useMemo(
    () => extractCollectionAuthSummary(collection),
    [collection]
  );

  if (!collection) {
    return (
      <div className="apt-resp-empty">
        <p>This collection was deleted or is no longer available.</p>
      </div>
    );
  }

  const updateFields = (patch) => {
    onUpdateReadme(collection.id, {
      ...readme,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleUatChange = (val) => {
    const nextContent = replaceUrlInMarkdown(
      readme.content,
      'UAT / Staging',
      readme.uatBaseUrl,
      val
    );
    updateFields({ uatBaseUrl: val, content: nextContent });
  };

  const handleProdChange = (val) => {
    const nextContent = replaceUrlInMarkdown(
      readme.content,
      'Production',
      readme.prodBaseUrl,
      val
    );
    updateFields({ prodBaseUrl: val, content: nextContent });
  };

  const handleSyncFromApis = () => {
    const regenerated = generateCollectionReadme(collection, environments, {
      uatBaseUrl: readme.uatBaseUrl,
      prodBaseUrl: readme.prodBaseUrl,
      summary: readme.summary,
    });
    onUpdateReadme(collection.id, regenerated);
    onToast?.(`Synced README with ${countCollectionRequests(collection)} API(s) & workflow diagram`);
  };

  const handleInsertMermaid = (kind) => {
    const snippet = MERMAID_TEMPLATES[kind] || MERMAID_TEMPLATES.sequence;
    const nextContent = `${(readme.content || '').trimEnd()}\n\n### Workflow Diagram\n\n${snippet}\n`;
    updateFields({ content: nextContent });
    if (viewMode === 'preview') setViewMode('split');
    onToast?.(`Inserted Mermaid ${kind} diagram`);
  };

  const handleCopy = (text, key, toastLabel) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    onToast?.(toastLabel);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const handleExportMd = () => {
    const blob = new Blob([readme.content || ''], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = (collection.name || 'collection').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.href = url;
    a.download = `${slug}-README.md`;
    a.click();
    URL.revokeObjectURL(url);
    onToast?.('Exported README.md');
  };

  const isDarkTheme =
    typeof document === 'undefined' ||
    document.documentElement.getAttribute('data-theme-mode') !== 'light';

  return (
    <div className="apt-readme">
      {/* Header Toolbar */}
      <div className="apt-readme-head">
        <div className="apt-readme-title-wrap">
          <span className="apt-readme-pin">📌 Pinned README</span>
          <h2 className="apt-readme-title">{collection.name}</h2>
          <span className="apt-pill">{countCollectionRequests(collection)} APIs</span>
          {authSummary.map((a) => (
            <span key={a.method} className="apt-readme-auth-pill">
              🔐 {a.method}
            </span>
          ))}
        </div>

        <div className="apt-readme-actions">
          <div className="apt-diff-seg" role="tablist" aria-label="README view mode">
            {[
              { id: 'preview', label: 'Preview' },
              { id: 'split', label: 'Split' },
              { id: 'edit', label: 'Edit' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                className={`apt-diff-seg-btn ${viewMode === m.id ? 'active' : ''}`}
                onClick={() => setViewMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="apt-copy-btn"
            onClick={handleSyncFromApis}
            title="Regenerate API table, auth methods, and Mermaid workflow diagram from this collection's current requests"
          >
            ↻ Sync APIs
          </button>
          <button
            type="button"
            className="apt-copy-btn"
            onClick={() => handleCopy(readme.content, 'md', 'README Markdown copied')}
          >
            {copiedKey === 'md' ? '✓ Copied' : 'Copy MD'}
          </button>
          <button type="button" className="apt-copy-btn" onClick={handleExportMd}>
            Export .md
          </button>
        </div>
      </div>

      {/* Quick UAT / Prod Base URL Strip */}
      <div className="apt-readme-urls">
        <div className="apt-readme-url-box">
          <span className="apt-readme-env-badge apt-readme-env-badge--uat">UAT</span>
          <input
            aria-label="UAT Base URL"
            className="apt-readme-url-input"
            value={readme.uatBaseUrl || ''}
            onChange={(e) => handleUatChange(e.target.value)}
            placeholder="https://uat-api.example.com"
          />
          <button
            type="button"
            className="apt-copy-btn"
            onClick={() => handleCopy(readme.uatBaseUrl, 'uat', 'UAT Base URL copied')}
          >
            {copiedKey === 'uat' ? '✓' : 'Copy'}
          </button>
        </div>

        <div className="apt-readme-url-box">
          <span className="apt-readme-env-badge apt-readme-env-badge--prod">PROD</span>
          <input
            aria-label="Prod Base URL"
            className="apt-readme-url-input"
            value={readme.prodBaseUrl || ''}
            onChange={(e) => handleProdChange(e.target.value)}
            placeholder="https://api.example.com"
          />
          <button
            type="button"
            className="apt-copy-btn"
            onClick={() => handleCopy(readme.prodBaseUrl, 'prod', 'Prod Base URL copied')}
          >
            {copiedKey === 'prod' ? '✓' : 'Copy'}
          </button>
        </div>
      </div>

      {/* Mermaid Quick-Insert Bar (Edit / Split mode) */}
      {(viewMode === 'edit' || viewMode === 'split') && (
        <div className="apt-readme-mmd-bar">
          <span className="apt-readme-mmd-lbl">Insert Mermaid Diagram:</span>
          <button type="button" className="apt-copy-btn" onClick={() => handleInsertMermaid('sequence')}>
            + Sequence Flow
          </button>
          <button type="button" className="apt-copy-btn" onClick={() => handleInsertMermaid('flowchart')}>
            + Flowchart
          </button>
          <button type="button" className="apt-copy-btn" onClick={() => handleInsertMermaid('state')}>
            + State Diagram
          </button>
          <span className="apt-hint" style={{ marginLeft: 'auto' }}>
            Wrap diagram code in <code>```mermaid ... ```</code> to render live diagrams.
          </span>
        </div>
      )}

      {/* Main Content Area */}
      <div className={`apt-readme-body apt-readme-body--${viewMode}`}>
        {(viewMode === 'edit' || viewMode === 'split') && (
          <div className="apt-readme-editor">
            <CodeMirror
              value={readme.content || ''}
              height="100%"
              extensions={[markdownLang()]}
              theme={isDarkTheme ? oneDark : undefined}
              onChange={(val) => updateFields({ content: val })}
              placeholder="Write collection overview, auth notes, UAT/Prod URLs, and ```mermaid diagrams..."
            />
          </div>
        )}

        {(viewMode === 'preview' || viewMode === 'split') && (
          <div className="apt-readme-preview" role="region" aria-label="Collection README preview">
            <MarkdownWithMermaid markdown={readme.content || ''} />
          </div>
        )}
      </div>
    </div>
  );
}
