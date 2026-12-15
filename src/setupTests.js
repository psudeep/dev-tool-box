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

// Mock Electron preload API
window.electronAPI = {
  platform: 'darwin',
  getAppVersion: jest.fn(() => Promise.resolve('1.0.0')),
  showSaveDialog: jest.fn(() => Promise.resolve({ canceled: false, filePath: 'test.json' })),
  httpRequest: jest.fn(() =>
    Promise.resolve({ status: 200, statusText: 'OK', headers: {}, data: '{}', error: false })
  ),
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
