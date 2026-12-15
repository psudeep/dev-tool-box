---
description: Coding, architecture, security, styling, and testing standards for Dev Toolbox.
---

# Dev Toolbox — Coding & Engineering Rules

## Language & File Conventions
- Keep the codebase in **plain JavaScript (ES6+ / JSX)** unless a TypeScript migration is explicitly requested.
- One tool/page component per file in `src/components/` using PascalCase (`ToolName.js`). Co-locate component-specific CSS alongside the component (`ToolName.css`) when shared classes in `src/index.css` / `src/App.css` are insufficient.
- Unit tests live in `src/__tests__/components/<ToolName>.test.js`. E2E tests live in `src/__tests__/e2e/<feature>.test.js`.

## Electron & Security Rules
- **Never** set `nodeIntegration: true`, `contextIsolation: false`, or `enableRemoteModule: true` in `src/main/main.js`.
- **Never** import `electron`, `ipcRenderer`, or Node core modules inside React renderer components (`src/components/**`, `src/App.js`).
- Declare every new IPC channel explicitly in both `src/main/main.js` (`ipcMain.handle` / `webContents.send`) and `src/main/preload.js` (`contextBridge.exposeInMainWorld('electronAPI', ...)`), and update the mock in `src/__tests__/setup.js`.
- Sanitize any dynamically rendered HTML with `DOMPurify.sanitize(...)` before passing to `dangerouslySetInnerHTML` (avoid `dangerouslySetInnerHTML` altogether when JSX rendering works).
- Validate user input at component boundaries and surface clean user-facing error banners/messages rather than throwing unhandled exceptions.

## Component & State Patterns
- Tools must stay **self-contained** — use local React hooks (`useState`, `useEffect`, `useCallback`, `useRef`) with no cross-tool coupling.
- Default CodeMirror editor themes to **dark mode** (`const [isDarkMode, setIsDarkMode] = useState(true);` with `oneDark`) to match the app's dark-first shell.
- Standard tool UX pattern: `.tool-container` → `.tool-header` (`.tool-title`, `.tool-description`) → controls section (action buttons + Dark Mode toggle + Copy + Clear) → `.split-layout` (`.split-panel` input left, output right) → Sample data section.
- For full-bleed multi-pane workspaces like `ApiTester`, scope all styles with a component prefix (e.g. `.apt-*`) and add the route to `isNoPadding` in `src/App.js`.
- Always clean up global listeners (`window.electronAPI.removeAllListeners`, `document.removeEventListener`) in `useEffect` cleanup functions.
- Copy to clipboard via `navigator.clipboard.writeText(...)` (already mocked in test setup).

## Styling & Design Tokens
- Follow the dark-first palette defined in `src/index.css` and `src/App.css`:
  - App background: `#1a1a1a` | Main surface: `#1e1e1e` | Elevated surface/cards/inputs: `#252526` | Borders: `#333` / `#2e2e2e`
  - Text: `#e0e0e0` / `#d4d4d4` | Muted text: `#999`
  - Accents: Primary `#0078d4`, Success `#49cc90`, Danger `#f93e3e`, Warning `#fca130`
- Prefer shared CSS classes (`.btn`, `.btn-primary`, `.form-control`, `.card`, `.alert`, `.split-layout`) or co-located stylesheets over inline styles (reserve inline styles for truly dynamic values like picked colors or method badges).
- Account for the fixed `44px` top navigation bar (`.topnav` in `src/components/Sidebar.css`) on all layouts.

## Adding a New Tool (Summary)
When adding a tool, update all integration points (or follow `.agents/skills/add-new-tool/SKILL.md`):
1. `src/components/<ToolName>.js` (+ optional `<ToolName>.css`)
2. Route in `src/App.js`
3. Tab entry in `src/components/Sidebar.js`
4. Native Tools menu item in `src/main/main.js`
5. Card entry in `src/components/Home.js`
6. Component tests in `src/__tests__/components/<ToolName>.test.js`
7. Update `GEMINI.md` and `.agents/context/project-memory.md` (and `docs/index.md` / `CLAUDE.md` if keeping all docs synced).
