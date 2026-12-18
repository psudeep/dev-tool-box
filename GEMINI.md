---
description: Primary project guide, architecture overview, conventions, and memory entrypoint for Dev Toolbox.
---

# Dev Toolbox — Gemini Project Guide

## Project Overview

**Dev Toolbox** (`dev-toolbox`, v1.0.0, app ID `com.devtools.toolbox`) is a cross-platform desktop application built with **Electron + React** bundling 8 offline-first developer utilities into a single dark-themed desktop app for macOS, Windows, and Linux.

- **Architecture & deep context**: `.agents/context/project-memory.md`
- **Coding & security rules**: `.agents/rules/coding-standards.md`
- **New tool runbook skill**: `.agents/skills/add-new-tool/SKILL.md`
- **Other project docs**: `README.md`, `docs/index.md`, `CLAUDE.md` (note: `CLAUDE.md` and `docs/index.md` predate the top-bar navigation, dark-first redesign, Electron 41 upgrade, and Postman-style API Tester overhaul — always verify against source files).

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Desktop shell | Electron `^41.0.3` + `electron-is-dev` |
| UI framework | React `18.2` + React Router `6.8` (CRA / `react-scripts 5.0.1`) |
| Language | Plain JavaScript (no TypeScript) |
| Code editors | CodeMirror 6 (`@uiw/react-codemirror`, JSON / JS / HTML / Markdown, `oneDark`) |
| HTTP client | Main-process Node `http`/`https` IPC proxy (`http-request`, bypasses CORS) with `axios` fallback for browser dev |
| Markdown | `marked ^9.1.2` + `dompurify ^3.0.5` |
| Color picker | `react-color` (`SketchPicker`) |
| Packaging | `electron-builder ^24.6.4` (macOS DMG x64/arm64, Win NSIS x64/ia32, Linux AppImage/DEB x64) |
| Testing | Jest `29.5` + React Testing Library (`@testing-library/react`) |

## Directory Structure

```text
dev_tool_box/
├── src/
│   ├── main/
│   │   ├── main.js              # Electron main process: BrowserWindow, menus, dock icon, IPC handlers
│   │   ├── preload.js           # Secure contextBridge exposing window.electronAPI
│   │   └── updater.js           # GitHub Releases auto-updater (check, download, atomic macOS .app swap)
│   ├── components/
│   │   ├── Home.js / Home.css           # Landing grid of 8 tool cards
│   │   ├── Sidebar.js / Sidebar.css     # Fixed horizontal top navigation bar (.topnav, 48px)
│   │   ├── UpdateTicker.js              # Top-bar "Restart to Update" ticker & version pill
│   │   ├── JsonFormatter.js             # Tool 1: JSON format / minify / validate
│   │   ├── Decoder.js                   # Tool 2: Base64 encode/decode + JWT inspector
│   │   ├── CurlConverter.js             # Tool 3: cURL → Fetch / Axios / XHR / Python
│   │   ├── RegexTester.js               # Tool 4: Live regex matcher & capture groups
│   │   ├── ColorPicker.js               # Tool 5: HEX/RGB/HSL picker, palette & WCAG contrast
│   │   ├── MarkdownPreview.js           # Tool 6: Live GFM split preview & HTML export
│   │   ├── ApiTester.js / ApiTester.css # Tool 7: Full Postman-style REST client
│   │   └── Notes.js / Notes.css         # Tool 8: Rich-text developer notes workspace
│   ├── __tests__/
│   │   └── components/
│   │       ├── JsonFormatter.test.js
│   │       ├── Tools.test.js
│   │       └── Notes.test.js
│   ├── setupTests.js            # CRA auto-loaded Jest setup (Electron API, clipboard, CodeMirror mock)
│   ├── App.js / App.css         # BrowserRouter, menu IPC navigation listener, shared tool layout CSS
│   └── index.js / index.css     # React root + dark-first global design tokens & utility classes
├── public/                      # index.html, manifest.json, favicon.ico, icon.png, icon.svg
├── docs/index.md                # Legacy architecture doc
├── .agents/                     # Antigravity/Gemini rules, context memory, and skills
├── .claude/                     # Claude Code config (mirrors conventions)
├── jest.e2e.config.js           # E2E Jest config targeting src/__tests__/e2e/**/*.test.js
├── package.json
├── README.md
├── CLAUDE.md
└── GEMINI.md                    # This file
```

## Common Commands

```bash
npm run dev              # React dev server (PORT=3004) + wait-on + Electron (opens DevTools)
npm run start-renderer   # React dev server only on http://localhost:3004
npm start                # Electron only (requires renderer running on port 3004)
npm test                 # Jest unit tests (CRA runner — see Known Gotchas below)
npm run test:e2e         # Jest E2E tests (jest.e2e.config.js)
npm run build            # React production build → build/
npm run build:mac        # Build React + package macOS arm64 & x64 DMG + ZIP → dist/
npm run release:patch    # Bump patch version, tag vX.Y.Z, push to trigger GitHub Release CI
npm run release:minor    # Bump minor version, tag vX.Y.Z, push to trigger GitHub Release CI
```

## Architecture Essentials

### Process Boundary & Security
- **Main process (`src/main/main.js`)**: `BrowserWindow` (1320×860, min 900×620, `#0f1117` background, `hiddenInset` titlebar on macOS) with `contextIsolation: true`, `nodeIntegration: false`, `enableRemoteModule: false`. Never weaken these flags. Uses `app.whenReady().then(...)` to set the custom macOS Dock icon (`public/icon.png` / `build/icon.png`), native macOS application menu (`Cmd/Ctrl+0..7` shortcuts), and window.
- **Preload (`src/main/preload.js`)**: Sole IPC bridge via `contextBridge.exposeInMainWorld('electronAPI', ...)`. Never import `ipcRenderer` or Node modules in React components.
- **IPC surface (`window.electronAPI`)**:
  - `platform` (`process.platform` for macOS traffic-light clearance & shortcut labels)
  - `getAppVersion()` → `ipcMain.handle('get-app-version')`
  - `showSaveDialog()` → `ipcMain.handle('show-save-dialog')`
  - `storeGetAllSync()` / `storeSet(key, val)` / `storeRemove(key)` / `openDataFolder()` → origin-independent workspace disk store (`src/main/store.js`, `<userData>/data/workspace.json`)
  - `httpRequest(opts)` → `ipcMain.handle('http-request')` (CORS-free Node `http`/`https` proxy with redirect following and gzip/br/deflate decompression)
  - `onNavigateTo(cb)` ← `webContents.send('navigate-to', route)` (wired in `App.js` from Tools menu)
  - `onMenuNew(cb)` / `onMenuOpen(cb)` ← File menu events (`menu-new` wired in `ApiTester`)
  - `removeAllListeners(channel)`

### Routing, Shortcuts & Layout (`src/App.js`)
- Uses `HashRouter` on `file:` (packaged Electron) and `BrowserRouter` on `http:` (dev server).
- Unified `48px` fixed top navigation bar in `src/components/Sidebar.js` (`.topnav`, draggable on macOS with traffic-light clearance, custom toolbox logo, SVG tool icons, and `⌘K` Quick Jump Command Palette).
- Global keyboard shortcuts: `Cmd/Ctrl+K` (Command Palette), `Cmd/Ctrl+0` (Home), `Cmd/Ctrl+1..8` (tools).
- Routes: `/`, `/json-formatter`, `/decoder`, `/curl-converter`, `/regex-tester`, `/color-picker`, `/markdown-preview`, `/api-tester`, `/notes`.
- `/api-tester` and `/notes` apply `.main-content--no-padding` (`padding: 0; overflow: hidden;`) for full-bleed multi-pane workspaces.

### State & Persistence
- Most tools are purely ephemeral `useState` components with no cross-tool state.
- `ApiTester` and `Notes` persist workspace state via `src/utils/storage.js` into an origin-independent atomic JSON disk store (`src/main/store.js`, stored at `<userData>/data/workspace.json`, accessible via **File → Open Data Folder**), with automatic one-time migration from legacy `localStorage` and browser fallback:
  - `ApiTester`: `api-tabs`, `api-active-tab`, `api-collections`, `api-environments`, `api-active-env`, `api-sidebar-width`, `api-cache-responses`, `api-response-cache` (request history is in-memory only, capped at 50 entries).
  - `Notes`: `dev-toolbox-notes`, `dev-toolbox-active-note`, `dev-toolbox-notes-sidebar-width` (sanitized with `DOMPurify`).
- Global UI is **dark-first** using CSS tokens in `src/index.css` (`#0f1117` / `#151821` / `#1c202c`, warm copper `#e8955f` + cobalt `#3b82f6`). CodeMirror-based tools expose a per-component `isDarkMode` checkbox defaulting to `true`.

## Key Gotchas & Notes

1. **Port 3004**: Hardcoded in both `package.json` (`start-renderer` / `dev`) and `src/main/main.js` (`startUrl`). Keep them in sync.
2. **DevTools**: Disabled by default on launch for a clean desktop UX; open via `View → Toggle Developer Tools` (`⌥⌘I`) or run with `OPEN_DEVTOOLS=1`.
3. **ApiTester placeholders**: `binary` file upload and `GraphQL` body modes are still UI placeholders; `localStorage` stores auth tokens in plaintext.
4. **Tests**: `src/setupTests.js` mocks `@uiw/react-codemirror` and `window.electronAPI`; run `npm test -- --watchAll=false` for unit tests (`JsonFormatter.test.js`, `Tools.test.js`). E2E tests in `src/__tests__/e2e/` are not yet written.
