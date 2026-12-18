import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import UpdateTicker from './UpdateTicker';
import './Sidebar.css';

export const TOOL_ITEMS = [
  { path: '/', name: 'Home', shortName: 'Home', shortcut: '0', keywords: 'dashboard overview tools' },
  { path: '/json-formatter', name: 'JSON Formatter', shortName: 'JSON', shortcut: '1', keywords: 'format minify validate beautify json' },
  { path: '/decoder', name: 'Base64 / JWT Decoder', shortName: 'Decoder', shortcut: '2', keywords: 'base64 jwt token encode decode' },
  { path: '/curl-converter', name: 'cURL Converter', shortName: 'cURL', shortcut: '3', keywords: 'curl fetch axios xhr python code' },
  { path: '/regex-tester', name: 'Regex Tester', shortName: 'Regex', shortcut: '4', keywords: 'regex regexp pattern match groups' },
  { path: '/color-picker', name: 'Color Picker', shortName: 'Colors', shortcut: '5', keywords: 'color hex rgb hsl wcag contrast palette' },
  { path: '/markdown-preview', name: 'Markdown Preview', shortName: 'Markdown', shortcut: '6', keywords: 'markdown md html gfm preview export' },
  { path: '/api-tester', name: 'API Tester', shortName: 'API Tester', shortcut: '7', keywords: 'api rest http postman request collections' },
  { path: '/notes', name: 'Notes', shortName: 'Notes', shortcut: '8', keywords: 'notes editor rich text checklist quote code memo scratchpad' },
];

export const ToolIcon = ({ path, size = 15 }) => {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true',
  };

  switch (path) {
    case '/':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case '/json-formatter':
      return (
        <svg {...props}>
          <path d="M8 3H7a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h1" />
          <path d="M16 3h1a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-1" />
        </svg>
      );
    case '/decoder':
      return (
        <svg {...props}>
          <rect x="3" y="11" width="18" height="10" rx="2" />
          <path d="M7 11V7a5 5 0 0 1 9.9-1" />
        </svg>
      );
    case '/curl-converter':
      return (
        <svg {...props}>
          <polyline points="16 18 22 12 16 6" />
          <polyline points="8 6 2 12 8 18" />
          <line x1="14" y1="4" x2="10" y2="20" />
        </svg>
      );
    case '/regex-tester':
      return (
        <svg {...props}>
          <circle cx="11" cy="11" r="7" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
          <path d="M8 11h6" />
        </svg>
      );
    case '/color-picker':
      return (
        <svg {...props}>
          <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
          <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
          <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
          <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
          <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
        </svg>
      );
    case '/markdown-preview':
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="8" y1="13" x2="16" y2="13" />
          <line x1="8" y1="17" x2="13" y2="17" />
        </svg>
      );
    case '/api-tester':
      return (
        <svg {...props}>
          <path d="M22 2L11 13" />
          <polygon points="22 2 15 22 11 13 2 9 22 2" />
        </svg>
      );
    case '/notes':
      return (
        <svg {...props}>
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
          <line x1="8" y1="7" x2="16" y2="7" />
          <line x1="8" y1="11" x2="14" y2="11" />
        </svg>
      );
    default:
      return null;
  }
};

const Sidebar = ({ onOpenCommandPalette, onOpenSettings }) => {
  const location = useLocation();
  const isMacElectron =
    typeof window !== 'undefined' && window.electronAPI?.platform === 'darwin';
  const iconSrc = `${process.env.PUBLIC_URL || ''}/icon.png`;

  return (
    <nav className={`topnav${isMacElectron ? ' topnav--mac' : ''}`}>
      <Link to="/" className="topnav-brand" title="Dev Toolbox Home (⌘0)">
        <img
          src={iconSrc}
          alt="Dev Toolbox"
          className="topnav-logo"
          width="24"
          height="24"
        />
        <span className="topnav-title">Dev Toolbox</span>
      </Link>

      <div className="topnav-divider" />

      <div className="topnav-tabs" role="tablist">
        {TOOL_ITEMS.map((tool) => {
          const isActive = location.pathname === tool.path;
          return (
            <Link
              key={tool.path}
              to={tool.path}
              className={`topnav-tab ${isActive ? 'active' : ''}`}
              title={`${tool.name} (${isMacElectron ? '⌘' : 'Ctrl+'}${tool.shortcut})`}
            >
              <ToolIcon path={tool.path} size={14} />
              <span>{tool.shortName}</span>
            </Link>
          );
        })}
      </div>

      <div className="topnav-spacer" />

      <UpdateTicker />

      <button
        type="button"
        className="topnav-cmd-btn"
        onClick={onOpenCommandPalette}
        title="Quick jump to any tool (⌘K)"
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <span>Quick Jump</span>
        <kbd className="kbd">{isMacElectron ? '⌘K' : 'Ctrl+K'}</kbd>
      </button>

      {onOpenSettings && (
        <button
          type="button"
          className="topnav-cmd-btn"
          style={{ padding: '4px 8px' }}
          onClick={() => onOpenSettings('themes')}
          title={`Settings — Themes, Account & Git Sync (${isMacElectron ? '⌘,' : 'Ctrl+,'})`}
          aria-label="Open Settings"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      )}
    </nav>
  );
};

export default Sidebar;
