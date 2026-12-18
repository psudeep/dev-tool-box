import React, { useEffect, useState, useRef } from 'react';
import {
  BrowserRouter,
  HashRouter,
  Routes,
  Route,
  useNavigate,
  useLocation,
} from 'react-router-dom';
import Sidebar, { TOOL_ITEMS, ToolIcon } from './components/Sidebar';
import JsonFormatter from './components/JsonFormatter';
import Decoder from './components/Decoder';
import CurlConverter from './components/CurlConverter';
import RegexTester from './components/RegexTester';
import ColorPicker from './components/ColorPicker';
import MarkdownPreview from './components/MarkdownPreview';
import ApiTester from './components/ApiTester';
import Notes from './components/Notes';
import Home from './components/Home';
import SettingsModal from './components/SettingsModal';
import { initTheme } from './utils/themes';
import './App.css';

const Router =
  typeof window !== 'undefined' && window.location.protocol === 'file:'
    ? HashRouter
    : BrowserRouter;

function CommandPalette({ open, onClose, onSelect }) {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef(null);

  const filtered = TOOL_ITEMS.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.shortName.toLowerCase().includes(q) ||
      item.keywords.includes(q)
    );
  });

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!open) return null;

  const isMac =
    typeof window !== 'undefined' && window.electronAPI?.platform === 'darwin';

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((idx) => (filtered.length ? (idx + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((idx) =>
        filtered.length ? (idx - 1 + filtered.length) % filtered.length : 0
      );
    } else if (e.key === 'Enter' && filtered[selectedIdx]) {
      e.preventDefault();
      onSelect(filtered[selectedIdx].path);
    }
  };

  return (
    <div
      className="cmd-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cmd-dialog" role="dialog" aria-label="Quick Jump">
        <div className="cmd-input-wrap">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            style={{ color: 'var(--text-muted)' }}
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            ref={inputRef}
            className="cmd-input"
            placeholder="Jump to a tool (e.g. JSON, JWT, Regex, API)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <kbd className="kbd">ESC</kbd>
        </div>

        <div className="cmd-list">
          {filtered.length === 0 ? (
            <div className="cmd-empty">No matching tools found</div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.path}
                type="button"
                className={`cmd-item ${idx === selectedIdx ? 'cmd-item--active' : ''}`}
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => onSelect(item.path)}
              >
                <div className="cmd-item-left">
                  <ToolIcon path={item.path} size={16} />
                  <div>
                    <div className="cmd-item-title">{item.name}</div>
                    <div className="cmd-item-sub">{item.path}</div>
                  </div>
                </div>
                <kbd className="kbd">
                  {isMac ? '⌘' : 'Ctrl+'}
                  {item.shortcut}
                </kbd>
              </button>
            ))
          )}
        </div>

        <div className="cmd-footer">
          <span>↑↓ Navigate · ↵ Open · Esc Close</span>
          <span>Dev Toolbox</span>
        </div>
      </div>
    </div>
  );
}

function AppContent() {
  const navigate = useNavigate();
  const location = useLocation();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState('themes');

  useEffect(() => {
    initTheme();
  }, []);

  useEffect(() => {
    const onOpenSettings = (e) => {
      setSettingsTab(e?.detail?.tab || 'themes');
      setSettingsOpen(true);
    };
    window.addEventListener('dev-toolbox-open-settings', onOpenSettings);
    return () => window.removeEventListener('dev-toolbox-open-settings', onOpenSettings);
  }, []);

  useEffect(() => {
    if (window.electronAPI) {
      const handleNavigate = (_event, route) => {
        navigate(route);
      };

      window.electronAPI.onNavigateTo(handleNavigate);

      return () => {
        window.electronAPI.removeAllListeners('navigate-to');
      };
    }
  }, [navigate]);

  useEffect(() => {
    const onKeyDown = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;

      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((open) => !open);
        return;
      }

      if (e.key === ',') {
        e.preventDefault();
        setSettingsTab('themes');
        setSettingsOpen((open) => !open);
        return;
      }

      // Cmd/Ctrl + 0..8 quick navigation
      if (/^[0-8]$/.test(e.key) && !e.shiftKey && !e.altKey) {
        const target = TOOL_ITEMS.find((t) => t.shortcut === e.key);
        if (target) {
          e.preventDefault();
          navigate(target.path);
          setCmdOpen(false);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  const isNoPadding =
    location.pathname === '/api-tester' || location.pathname === '/notes';

  return (
    <div className="app">
      <Sidebar
        onOpenCommandPalette={() => setCmdOpen(true)}
        onOpenSettings={(tab = 'themes') => {
          setSettingsTab(tab);
          setSettingsOpen(true);
        }}
      />
      <main className={`main-content${isNoPadding ? ' main-content--no-padding' : ''}`}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/json-formatter" element={<JsonFormatter />} />
          <Route path="/decoder" element={<Decoder />} />
          <Route path="/curl-converter" element={<CurlConverter />} />
          <Route path="/regex-tester" element={<RegexTester />} />
          <Route path="/color-picker" element={<ColorPicker />} />
          <Route path="/markdown-preview" element={<MarkdownPreview />} />
          <Route path="/api-tester" element={<ApiTester />} />
          <Route path="/notes" element={<Notes />} />
        </Routes>
      </main>
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onSelect={(path) => {
          navigate(path);
          setCmdOpen(false);
        }}
      />
      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}

function App() {
  return (
    <Router>
      <AppContent />
    </Router>
  );
}

export default App;
