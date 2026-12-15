---
name: add-new-tool
description: >-
  Use this skill when adding a new developer utility tool to Dev Toolbox.
  Guides scaffolding the React component, routing, top navigation bar, Electron
  native Tools menu, Home page card, unit tests, and project documentation.
---

# Add a New Tool to Dev Toolbox

Follow this checklist whenever scaffolding a new developer utility in Dev Toolbox.

## Required Inputs

Confirm or gather before implementing:
- **Tool name** (e.g. `UUID Generator`)
- **Component name** in PascalCase (e.g. `UuidGenerator`)
- **Route slug** in kebab-case (e.g. `/uuid-generator`)
- **Short description & feature tags** (for Home card)
- **Icon/emoji** (for Home card)
- **Layout style**: standard `.tool-container` split-pane (most tools) or full-bleed `.main-content--no-padding` (like `ApiTester`).

## Steps

### 1. Create the Component
1. Create `src/components/<ComponentName>.js` (plain JS, no TypeScript).
2. If custom styles are needed beyond `src/index.css` and `src/App.css`, create a co-located `src/components/<ComponentName>.css` using a unique class prefix.
3. Follow the standard tool UX conventions:
   - Wrap in `.tool-container` with `.tool-header` (`.tool-title`, `.tool-description`).
   - If using CodeMirror 6, default dark mode on: `const [isDarkMode, setIsDarkMode] = useState(true);` with `oneDark`.
   - Include controls: primary action(s), Clear button, Copy to clipboard (`navigator.clipboard.writeText`), and Sample Data buttons.
   - Use `.split-layout` with `.split-panel` (input left, output right) where appropriate.
   - Sanitize any HTML passed to `dangerouslySetInnerHTML` with `DOMPurify.sanitize(...)`.
   - Never import Electron or Node APIs directly; use `window.electronAPI` if IPC is needed.

### 2. Register the Route (`src/App.js`)
1. Import `<ComponentName>` from `./components/<ComponentName>`.
2. Add `<Route path="/<route-slug>" element={<ComponentName />} />` inside `<Routes>`.
3. If the tool requires a full-bleed layout, include `'/<route-slug>'` in the `isNoPadding` check.

### 3. Add Top Navigation Tab (`src/components/Sidebar.js`)
1. Append `{ path: '/<route-slug>', name: '<Short Nav Label>' }` to the `tools` array in `src/components/Sidebar.js`.

### 4. Add Native Menu Item (`src/main/main.js`)
1. In `createMenu()`, add a submenu entry under `label: 'Tools'`:
   ```js
   {
     label: '<Tool Name>',
     click: () => {
       mainWindow.webContents.send('navigate-to', '/<route-slug>');
     }
   }
   ```
2. If the tool introduces new IPC channels, declare them in `src/main/main.js` (`ipcMain.handle`), expose them in `src/main/preload.js`, and stub them in `src/__tests__/setup.js`.

### 5. Add Home Page Card (`src/components/Home.js`)
1. Add an entry to the `tools` array in `src/components/Home.js` with `path`, `name`, `icon`, `description`, and `features` (4 short tags).

### 6. Write Unit Tests
1. Create `src/__tests__/components/<ComponentName>.test.js`.
2. Cover: renders without crashing, primary transformation/validation behavior, sample data button, clear action, error handling, and dark mode toggle (if applicable).

### 7. Update Documentation & Memory
1. Update the directory tree / tool list in `GEMINI.md` and `.agents/context/project-memory.md`.
2. Update `README.md`, `docs/index.md`, and `CLAUDE.md` if keeping all docs synchronized.

## Verification
- Run `npm run build` to verify the React production bundle compiles cleanly without errors.
- Launch `npm run dev` (or verify navigation via top bar, Home card, and native `Tools` menu) to confirm routing, dark-theme contrast, and responsive layout below the 44px `.topnav`.
- Run `npm test -- --watchAll=false` once Jest setup/CodeMirror ESM config is healthy.
