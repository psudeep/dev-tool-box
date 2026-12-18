import '@testing-library/jest-dom';
import React from 'react';
import { TextEncoder, TextDecoder } from 'util';

if (typeof global.TextEncoder === 'undefined') {
  global.TextEncoder = TextEncoder;
}
if (typeof global.TextDecoder === 'undefined') {
  global.TextDecoder = TextDecoder;
}

// Lightweight CodeMirror 6 mock so unit tests can inspect and edit values cleanly in jsdom
jest.mock('@uiw/react-codemirror', () => ({
  __esModule: true,
  default: ({ value = '', onChange, placeholder = '', editable = true }) => (
    <textarea
      data-testid="codemirror-editor"
      value={value}
      placeholder={placeholder}
      readOnly={editable === false}
      onChange={(e) => onChange && onChange(e.target.value)}
    />
  ),
}));
jest.mock('@codemirror/lang-json', () => ({ json: () => [] }));
jest.mock('@codemirror/lang-javascript', () => ({ javascript: () => [] }));
jest.mock('@codemirror/lang-html', () => ({ html: () => [] }));
jest.mock('@codemirror/lang-markdown', () => ({ markdown: () => [] }));
jest.mock('@codemirror/theme-one-dark', () => ({ oneDark: {} }));
jest.mock('axios', () => ({
  __esModule: true,
  default: jest.fn(() =>
    Promise.resolve({ status: 200, statusText: 'OK', headers: {}, data: {} })
  ),
}));

// Mock Electron preload API
window.electronAPI = {
  platform: 'darwin',
  getAppVersion: jest.fn(() => Promise.resolve('1.0.0')),
  showSaveDialog: jest.fn(() => Promise.resolve({ canceled: false, filePath: 'test.json' })),
  httpRequest: jest.fn(() =>
    Promise.resolve({ status: 200, statusText: 'OK', headers: {}, data: '{}', error: false })
  ),
  getUpdateState: jest.fn(() =>
    Promise.resolve({ status: 'idle', currentVersion: '1.0.0', version: null, percent: 0 })
  ),
  checkForUpdates: jest.fn(() => Promise.resolve()),
  downloadUpdate: jest.fn(() => Promise.resolve()),
  quitAndInstallUpdate: jest.fn(() => Promise.resolve({ ok: true })),
  openExternalUrl: jest.fn(() => Promise.resolve()),
  onUpdateStatus: jest.fn(),
  storeGetAllSync: jest.fn(() => ({})),
  storeSet: jest.fn(() => Promise.resolve(true)),
  storeRemove: jest.fn(() => Promise.resolve(true)),
  openDataFolder: jest.fn(() => Promise.resolve('')),
  gitCheck: jest.fn(() => Promise.resolve({ available: true, version: 'git version 2.40.0' })),
  gitPickDirectory: jest.fn(() => Promise.resolve(null)),
  gitClone: jest.fn(() => Promise.resolve({ ok: true })),
  gitInspect: jest.fn(() => Promise.resolve({ ok: false, isGitRepo: false })),
  gitExportWorkspace: jest.fn(() => Promise.resolve({ ok: true, counts: { collections: 0, environments: 0, notes: 0 } })),
  gitImportWorkspace: jest.fn(() => Promise.resolve({ ok: true, counts: { collections: 0, environments: 0, notes: 0 }, data: {} })),
  gitCreateBranch: jest.fn(() => Promise.resolve({ ok: true })),
  gitCheckoutBranch: jest.fn(() => Promise.resolve({ ok: true })),
  gitMergeBranch: jest.fn(() => Promise.resolve({ ok: true })),
  gitCommit: jest.fn(() => Promise.resolve({ ok: true })),
  gitPull: jest.fn(() => Promise.resolve({ ok: true })),
  gitPush: jest.fn(() => Promise.resolve({ ok: true })),
  gitOpenFolder: jest.fn(() => Promise.resolve('')),
  onNavigateTo: jest.fn(),
  onMenuNew: jest.fn(),
  onMenuOpen: jest.fn(),
  removeAllListeners: jest.fn(),
};

// Mock clipboard API
Object.assign(navigator, {
  clipboard: {
    writeText: jest.fn(() => Promise.resolve()),
    readText: jest.fn(() => Promise.resolve('test')),
  },
});

// Mock URL blob helpers
global.URL.createObjectURL = jest.fn(() => 'mocked-url');
global.URL.revokeObjectURL = jest.fn();


// Mock Mermaid SVG rendering in JSDOM tests (plain functions so CRA resetMocks preserves them)
jest.mock('mermaid', () => ({
  __esModule: true,
  default: {
    initialize: () => {},
    render: (id, code) =>
      Promise.resolve({
        svg: `<svg data-testid="mermaid-svg" id="${id}"><text>${String(code || '').slice(0, 80)}</text></svg>`,
      }),
  },
}));
