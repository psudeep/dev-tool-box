# Dev Toolbox — Deep Project Memory & Context

> Reference memory file for Antigravity / Gemini sessions. Consult this when working deeply on architecture, `ApiTester`, Electron main/preload, packaging, tests, or refactoring existing tools.

## 1. Repository & Evolution Context

- **Repo**: `dev_tool_box` (branch `main`, version `1.0.0`, MIT license)
- **Key commits**:
  - `97dbffc`: Initial commit — Electron + React scaffold + 7 developer utilities + Jest/E2E configs + README.
  - `beddb13`: Added `CLAUDE.md`, `docs/index.md`, and `.claude/` (`context/`, `rules/`, `agents/`).
  - `497e9f3`: Redesigned `ApiTester` into a full Postman-style UI (`ApiTester.js` + `ApiTester.css`) and added main-process `http-request` IPC proxy.
  - `18f975f`: Added Postman v2.1 collection import/export, cURL import, header autocomplete, and 7-language code snippet generator to `ApiTester`.
  - `670a58f`: Restructured navigation from left sidebar to a fixed 44px horizontal top bar (`.topnav` in `Sidebar.js`/`Sidebar.css`), converted global theme to dark-first, and defaulted all CodeMirror tools to dark mode (`useState(true)`).
- **Recent packaging/icon work**: Custom app icons (`public/icon.png`, `public/icon.svg`, `public/favicon.ico`, `build/icon.icns`, `build/icon.ico`, `build/icon.png`), `app.setName('Dev Toolbox')`, and macOS Dock icon setup in `src/main/main.js`.

## 2. Main Process & IPC Contract

### `src/main/main.js`
- Window defaults: `1200×800`, min `800×600`, `show: false` (revealed on `ready-to-show`), icon `../../public/icon.png`.
- URL loading:
  - Dev (`electron-is-dev`): `http://localhost:3004` + auto-opens DevTools.
  - Prod: `file://${path.join(__dirname, '../../build/index.html')}`.
- App lifecycle: Sets app name `Dev Toolbox`, loads Dock icon on macOS (`public/icon.png` in dev, `process.resourcesPath/icon.png` in prod), keeps app alive on macOS when all windows close (`window-all-closed`), recreates window on `activate`.
- Application Menu:
  - `File`: New (`CmdOrCtrl+N` → `menu-new`), Open (`CmdOrCtrl+O` → file dialog → `menu-open` with selected path), Exit (`Cmd+Q` / `Ctrl+Q`).
  - `Edit`: Standard roles (undo, redo, cut, copy, paste, selectall).
  - `View`: Standard roles (reload, forceReload, toggleDevTools, zoom, fullscreen).
  - `Tools`: 7 items sending `navigate-to` with each tool's route path.
  - `Help`: About dialog (`Dev Toolbox v1.0.0`).
- IPC handlers (`ipcMain.handle`):
  - `get-app-version` → returns `app.getVersion()`.
  - `show-save-dialog` → `dialog.showSaveDialog` with JSON, Text, All Files filters.
  - `http-request` → Accepts `{ url, method, headers, body, timeout = 30000 }`. Uses Node `https` or `http` directly from main process to bypass browser CORS. Resolves to `{ status, statusText, headers, data, error: false }` or `{ status: 0, statusText, data: '', headers: {}, error: true, message }`. Note: does NOT automatically follow HTTP redirects (3xx) or decompress gzip/br bodies.

### `src/main/preload.js`
Exposes `window.electronAPI`:
- `getAppVersion()`
- `showSaveDialog()`
- `onNavigateTo(callback)`
- `onMenuNew(callback)`
- `onMenuOpen(callback)`
- `httpRequest(opts)`
- `removeAllListeners(channel)`

## 3. Component-by-Component Inventory

| File | Route | State / Features | External Deps Used |
|------|-------|------------------|--------------------|
| `Home.js` + `Home.css` | `/` | 7 tool cards (`tools-grid`) + 4 highlight items (`home-footer`). Note: subtitle still mentions "sidebar". | `react-router-dom` |
| `Sidebar.js` + `Sidebar.css` | (all) | Fixed horizontal top nav (`.topnav`, `44px` height, `#1a1a1a`), 8 links (Home + 7 tools), active pill highlight. File retains legacy `Sidebar` name. | `react-router-dom` |
| `JsonFormatter.js` | `/json-formatter` | Format (2-space), Minify, Validate (`JSON.parse`), Clear, Copy, 3 sample JSON buttons, `isDarkMode` (default `true`). | `@uiw/react-codemirror`, `@codemirror/lang-json`, `@codemirror/theme-one-dark` |
| `Decoder.js` | `/decoder` | Tab switcher (`base64` / `jwt`), Base64 encode/decode (`btoa`/`atob`), JWT 3-part base64url decoder displaying combined output + separate Header/Payload/Signature panels, 2 samples, `isDarkMode` (default `true`). Does NOT import `jwt-decode`. | `@uiw/react-codemirror`, `@codemirror/lang-json`, `@codemirror/theme-one-dark` |
| `CurlConverter.js` | `/curl-converter` | Regex-based `parseCurl` (`-X`, `-H`, `-d`, URL) → generates `fetch`, `axios`, or `xhr` JS snippets; 3 samples; `isDarkMode` (default `true`). | `@uiw/react-codemirror`, `@codemirror/lang-javascript`, `@codemirror/theme-one-dark` |
| `RegexTester.js` | `/regex-tester` | Live `useEffect` regex execution, 6 flags (`g`, `i`, `m`, `s`, `u`, `y`), match highlighting, numbered & named capture group list, 4 preset patterns (Email, URL, US Phone, Hex Color), `isDarkMode` (default `true`). | `@uiw/react-codemirror`, `@codemirror/theme-one-dark` |
| `ColorPicker.js` | `/color-picker` | `SketchPicker`, converts HEX → RGB/RGBA/HSL/HSLA with copy buttons, manual HEX input, 10-slot color palette history, 13 preset colors, white/color contrast preview. No dark mode toggle. | `react-color` |
| `MarkdownPreview.js` | `/markdown-preview` | Preloads rich sample Markdown on mount; `marked` (`gfm: true, breaks: true`) + `DOMPurify.sanitize`; 4 view modes (`split`, `markdown`, `preview`, `html`); copy MD/HTML; download standalone `markdown-export.html`; cheat sheet; `isDarkMode` (default `true`). | `@uiw/react-codemirror`, `@codemirror/lang-markdown`, `@codemirror/lang-html`, `@codemirror/theme-one-dark`, `marked`, `dompurify` |
| `ApiTester.js` + `ApiTester.css` | `/api-tester` | Postman-style workspace (full details below). Full-bleed via `.main-content--no-padding` in `App.js`. | `@uiw/react-codemirror`, `@codemirror/lang-json`, `@codemirror/theme-one-dark`, `axios`, `window.electronAPI.httpRequest` |
| `Notes.js` + `Notes.css` | `/notes` | Full-bleed rich-text developer notes workspace: resizable/collapsible left notes list (search, All/Pinned filters, pin, duplicate, delete) + spacious right WYSIWYG page (H1–H4 headings, 4 font families, 13–24px font size, bold/italic/underline/strikethrough, bulleted/numbered lists, interactive checklists, inline code, fenced code blocks, blockquotes, divider, HTML export). Persists in `localStorage` (`dev-toolbox-notes`, `dev-toolbox-active-note`, `dev-toolbox-notes-sidebar-width`). | `dompurify` |

## 4. ApiTester Architecture & Storage Schema

`src/components/ApiTester.js` (~1,817 lines) + `src/components/ApiTester.css` (~1,351 lines, `.apt-*` prefix) is the most complex module in the app.

### Internal Subcomponents (all in `ApiTester.js`)
- `SyntaxPre`: Custom single-pass token-based syntax highlighter for 7 languages (`cURL`, `Python`, `TypeScript`, `Go`, `Java`, `PHP`, `Ruby`). HTML-escapes token values before wrapping in `<span class="syn-*">`.
- `AutocompleteInput`: Dropdown autocomplete with keyboard navigation (`ArrowUp`/`ArrowDown`/`Enter`/`Escape`), used for HTTP Header keys (`COMMON_HEADERS`, 60+ entries).
- `KVTable`: Reusable checkbox + key + value + remove row table (Params, Headers, form-data/urlencoded).
- `Modal` & `Field`: Reusable modal dialog and form field wrapper.

### `localStorage` Persistence Keys
| Key | Format | Notes |
|-----|--------|-------|
| `api-tabs` | `Tab[]` | Response & `loading` stripped on save to avoid quota bloat |
| `api-active-tab` | `string` (tab id) | Currently focused tab |
| `api-collections` | `{ id, name, requests: Request[] }[]` | Saved request collections |
| `api-environments` | `{ id, name, vars: { key, value }[] }[]` | Default contains `{ id: 'none', name: 'No Environment', vars: [] }` |
| `api-active-env` | `string` (env id, raw string) | Active environment for `{{VAR}}` interpolation |
| `api-sidebar-width` | `string` (px int, default `260`, clamped `180..500`) | Collections panel width |

*Request history (`history` state) is in-memory only (max 50 items).*

### Key Capabilities
- **Environment interpolation**: `{{VAR_NAME}}` regex `/\{\{(\w+)\}\}/g` applied to URL, query params, headers, bearer/basic auth, and raw body. Live preview banner shown below URL input when vars resolve.
- **Imports**:
  - **cURL import** (`parseCurlCommand`): Quote-aware tokenizer handling line continuations (`\\\n`), `-X`/`--request`, `-H`/`--header` (auto-extracts Bearer, Basic, and `Token` auth), `-d`/`--data`/`--data-raw`/`--data-binary`, `-u`/`--user`, query string extraction, and JSON beautification.
  - **Postman v2.1 Collection import**: Drag-and-drop `.json`, file picker, or paste JSON; recursively flattens nested folders (`flattenPostmanItems`); imports collection-level `variable[]` into a new active Environment.
- **Export**: Exports any collection to Postman v2.1 `.postman_collection.json` via Blob download.
- **Code Snippets**: Live generation in Response → `Code Snippet` tab for `cURL`, `Python` (`requests`), `TypeScript` (`fetch`), `Go` (`net/http`), `Java` (`HttpClient`), `PHP` (`curl`), `Ruby` (`net/http`).
- **Execution**: Prefers `window.electronAPI.httpRequest` (CORS-free) when running in Electron; falls back to `axios` in browser dev.

## 5. Dependencies & Unused Packages

Installed in `package.json` `dependencies` but **not currently imported** anywhere in `src/`:
- `@monaco-editor/react` (`^4.6.0`)
- `js-beautify` (`^1.14.9`)
- `jsonlint` (`^1.6.3`)
- `jwt-decode` (`^3.1.2`)

## 6. Resolved Bugs & Remaining Technical Debt

### Resolved in Latest Redesign & Bugfix Pass
- Fixed `app.whenReady(() => ...)` → `app.whenReady().then(...)` in `src/main/main.js` so the custom macOS Dock icon (`public/icon.png` / `build/icon.png`), native macOS menu (`Cmd/Ctrl+0..7`), and window open immediately on startup.
- Added HTTP redirect following (up to 5 hops), gzip/br/deflate decompression, and safe URL error handling in `main.js` `http-request` IPC proxy.
- Switched to `HashRouter` on `file:` builds, removed non-existent `public/electron.js` from `package.json`, and darkened `public/index.html` body background to prevent white flash.
- Fixed `RegexTester.js` XSS (`dangerouslySetInnerHTML`), broken `offset += 47` highlighting bug, and light `#f8f9fa` match cards by rendering safe React JSX segments with dark-themed match cards.
- Fixed `ApiTester.js`: `jsonError` check (`bodyType === 'raw' && rawLang === 'JSON'`), stale `sidebarWidth` localStorage save, separate `bodyForm` rows with real `form-data` & `x-www-form-urlencoded` serialization, `DELETE` with body, `⌘↵`/`⌘S`/`⌘T` shortcuts, direct cURL paste in URL bar, and functional `Cookies` tab.
- Fixed `Decoder.js` UTF-8 Base64 encoding/decoding, base64url padding, JWT claim expiration inspection, and sample tab switching.
- Fixed `CurlConverter.js` multiline cURL parsing, header values containing colons, implicit `POST`, and added Python output.
- Fixed `ColorPicker.js` manual HEX typing and added real WCAG 2.1 contrast ratio checks (`AA`/`AAA`).
- Fixed Jest setup (`src/setupTests.js`, CodeMirror 6 mock, removed duplicate `src/__tests__/setup.js`); unit tests (`JsonFormatter.test.js`, `Tools.test.js`) pass cleanly.

### Remaining Notes
- `ApiTester` `binary` upload and `GraphQL` body modes remain UI placeholders; auth tokens in `localStorage` are stored in plaintext.
- No E2E tests in `src/__tests__/e2e/` yet.
- `CLAUDE.md` and `docs/index.md` remain legacy references from commit `beddb13`.
