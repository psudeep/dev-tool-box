import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ToolIcon } from './Sidebar';
import './Home.css';

const TOOLS = [
  {
    path: '/json-formatter',
    name: 'JSON Formatter',
    shortcut: '1',
    accent: '#60a5fa',
    description: 'Format, minify, sort keys, and validate JSON with live size and error diagnostics.',
    features: ['Format & Minify', 'Sort Keys', 'Custom Indent', 'Live Validation'],
  },
  {
    path: '/decoder',
    name: 'Base64 / JWT Decoder',
    shortcut: '2',
    accent: '#a78bfa',
    description: 'UTF-8 safe Base64 encode/decode and JWT token inspection with expiration status.',
    features: ['UTF-8 Base64', 'JWT Header & Payload', 'Expiry Check', 'Auto-Detect'],
  },
  {
    path: '/curl-converter',
    name: 'cURL Converter',
    shortcut: '3',
    accent: '#34d399',
    description: 'Parse complex cURL commands into clean Fetch, Axios, XHR, or Python code.',
    features: ['Fetch & Axios', 'Python & XHR', 'Multiline cURL', 'Auth & Headers'],
  },
  {
    path: '/regex-tester',
    name: 'Regex Tester',
    shortcut: '4',
    accent: '#f59e0b',
    description: 'Test regular expressions live with highlighted matches and capture group inspection.',
    features: ['Live Highlights', 'Named Groups', 'All 6 Flags', 'Common Presets'],
  },
  {
    path: '/color-picker',
    name: 'Color Picker',
    shortcut: '5',
    accent: '#f472b6',
    description: 'Pick and convert HEX, RGB, and HSL colors with live WCAG contrast ratio checks.',
    features: ['HEX / RGB / HSL', 'WCAG AA & AAA', 'Color Palette', '1-Click Copy'],
  },
  {
    path: '/markdown-preview',
    name: 'Markdown Preview',
    shortcut: '6',
    accent: '#38bdf8',
    description: 'Write GitHub Flavored Markdown with real-time sanitized preview and HTML export.',
    features: ['GFM Support', '4 View Modes', 'Word Stats', 'HTML Export'],
  },
  {
    path: '/api-tester',
    name: 'API Tester',
    shortcut: '7',
    accent: '#e8955f',
    description: 'CORS-free desktop REST client with collections, environments, Postman import, and snippets.',
    features: ['Collections & Envs', 'Postman v2.1', 'cURL Paste', '7-Lang Snippets'],
  },
  {
    path: '/notes',
    name: 'Notes',
    shortcut: '8',
    accent: '#fbbf24',
    description: 'Rich developer notes workspace with sidebar list, checklists, code blocks, quotes, and typography controls.',
    features: ['Rich Formatting', 'Checklists', 'Code & Quotes', 'Fonts & Headers'],
  },
];

const Home = () => {
  const [filter, setFilter] = useState('');
  const navigate = useNavigate();
  const isMac =
    typeof window !== 'undefined' && window.electronAPI?.platform === 'darwin';
  const modKey = isMac ? '⌘' : 'Ctrl+';
  const iconSrc = `${process.env.PUBLIC_URL || ''}/icon.png`;

  const visibleTools = TOOLS.filter((t) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      t.features.some((f) => f.toLowerCase().includes(q))
    );
  });

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter' && visibleTools.length > 0) {
      navigate(visibleTools[0].path);
    }
  };

  return (
    <div className="home">
      <div className="home-hero">
        <div className="home-hero-brand">
          <img
            src={iconSrc}
            alt="Dev Toolbox"
            className="home-hero-logo"
            width="52"
            height="52"
          />
          <div>
            <h1 className="home-title">Dev Toolbox</h1>
            <p className="home-subtitle">
              Fast, offline-first developer utilities in one native desktop workspace.
            </p>
          </div>
        </div>

        <div className="home-search-wrap">
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="home-search-icon"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            className="home-search-input"
            placeholder="Filter tools or press ⌘K anywhere..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={handleSearchKeyDown}
          />
          {filter && (
            <button
              type="button"
              className="home-search-clear"
              onClick={() => setFilter('')}
              aria-label="Clear filter"
            >
              ×
            </button>
          )}
        </div>
      </div>

      <div className="tools-grid">
        {visibleTools.map((tool) => (
          <Link
            key={tool.path}
            to={tool.path}
            className="tool-card"
            style={{ '--card-accent': tool.accent }}
          >
            <div className="tool-card-top">
              <div className="tool-card-icon-wrap">
                <ToolIcon path={tool.path} size={20} />
              </div>
              <kbd className="kbd">
                {modKey}
                {tool.shortcut}
              </kbd>
            </div>
            <h3 className="tool-card-title">{tool.name}</h3>
            <p className="tool-card-description">{tool.description}</p>
            <div className="tool-card-features">
              {tool.features.map((feature) => (
                <span key={feature} className="feature-tag">
                  {feature}
                </span>
              ))}
            </div>
          </Link>
        ))}
      </div>

      {visibleTools.length === 0 && (
        <div className="home-empty">
          No tools matched &ldquo;{filter}&rdquo;.
        </div>
      )}

      <div className="home-strip">
        <div className="home-strip-item">
          <span className="home-strip-dot" />
          <strong>100% Local Processing</strong> — your JSON, tokens, and regexes stay on your machine
        </div>
        <div className="home-strip-item">
          <span className="home-strip-dot" />
          <strong>CORS-Free API Client</strong> — desktop proxy bypasses browser restrictions
        </div>
        <div className="home-strip-item">
          <span className="home-strip-dot" />
          <strong>Keyboard-First</strong> — press <kbd className="kbd">{modKey}K</kbd> or <kbd className="kbd">{modKey}1–8</kbd> anytime
        </div>
      </div>
    </div>
  );
};

export default Home;
