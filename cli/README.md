<p align="center">
  <img src="https://raw.githubusercontent.com/psudeep/dev-tool-box/main/public/icon.png" alt="Dev Toolbox Icon" width="84" />
</p>

<h1 align="center">Dev Toolbox</h1>

<p align="center">
  <strong>Offline-first, zero-login desktop developer workbench for macOS, Windows &amp; Linux.</strong><br/>
  CORS-free API Tester · JSON Auto-Repair · JWT Decoder · cURL Converter · Regex Tester · Color WCAG Picker · Markdown Preview · Rich Notes
</p>

<p align="center">
  <a href="https://dev-tool-box.prashant-sudeep89.workers.dev"><img src="https://img.shields.io/badge/Live%20Web%20App-Try%20in%20Browser-e8955f.svg" alt="Live Web App" /></a>
  <a href="https://dev-tool-box.prashant-sudeep89.workers.dev/mcp"><img src="https://img.shields.io/badge/MCP%20Server-%2Fmcp-a78bfa.svg" alt="MCP Server" /></a>
  <a href="https://www.npmjs.com/package/dev-toolbox-cli"><img src="https://img.shields.io/npm/v/dev-toolbox-cli.svg?color=3b82f6" alt="npm version" /></a>
  <a href="https://github.com/psudeep/dev-tool-box/releases"><img src="https://img.shields.io/github/v/release/psudeep/dev-tool-box?color=34d399" alt="GitHub release" /></a>
  <img src="https://img.shields.io/badge/license-MIT-1c202c" alt="MIT License" />
</p>

- **Try Live in Browser:** [https://dev-tool-box.prashant-sudeep89.workers.dev](https://dev-tool-box.prashant-sudeep89.workers.dev)
- **Use with Claude Code (MCP):** `claude mcp add --transport http dev-toolbox https://dev-tool-box.prashant-sudeep89.workers.dev/mcp`

---

## Screenshots

### Home Dashboard & Quick Jump (`⌘K`)
![Dev Toolbox Home Dashboard](https://raw.githubusercontent.com/psudeep/dev-tool-box/main/docs/screenshots/home.png)

### Postman-Style API Tester (CORS-Free)
![Dev Toolbox API Tester](https://raw.githubusercontent.com/psudeep/dev-tool-box/main/docs/screenshots/api-tester.png)

### JSON Formatter, Validator & Auto-Repair
![Dev Toolbox JSON Formatter](https://raw.githubusercontent.com/psudeep/dev-tool-box/main/docs/screenshots/json-formatter.png)

### Rich Developer Notes Workspace
![Dev Toolbox Notes](https://raw.githubusercontent.com/psudeep/dev-tool-box/main/docs/screenshots/notes.png)

---

## Quick Start (Step-by-Step)

### 1. Install via npm (Recommended — macOS, Windows & Linux)
```bash
npm install -g dev-toolbox-cli
```

### 2. Launch the Desktop App
```bash
dev-toolbox
```
On first run, the CLI automatically detects your OS & CPU architecture (`arm64` / `x64`), downloads the latest native release from [GitHub Releases](https://github.com/psudeep/dev-tool-box/releases), installs it, and opens **Dev Toolbox**.

Or try it in one step without installing globally:
```bash
npx dev-toolbox-cli
```

### 3. Stay Up to Date
- **In-App Auto-Update Ticker**: Whenever a new release is published, Dev Toolbox downloads it in the background and shows a **`Restart to Update`** pill in the top toolbar — click it to update and relaunch automatically.
- **CLI Update Command**:
  ```bash
  dev-toolbox --update
  ```

### 4. Other Commands
```bash
dev-toolbox --version     # Show CLI and installed desktop app version
dev-toolbox --install     # Force-check or reinstall the native app
dev-toolbox --uninstall   # Remove Dev Toolbox from your machine
dev-toolbox --help        # Display CLI usage options
```

---

## Alternative One-Line Native Installers (No Node.js Required)

- **macOS (Apple Silicon & Intel)**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/psudeep/dev-tool-box/main/scripts/install.sh | bash
  ```
- **Windows (PowerShell)**:
  ```powershell
  irm https://raw.githubusercontent.com/psudeep/dev-tool-box/main/scripts/install.ps1 | iex
  ```
- **Direct Downloads**: Grab `.dmg`, `.exe`, or `.AppImage` installers directly from [GitHub Releases](https://github.com/psudeep/dev-tool-box/releases).

---

## All 8 Built-In Utilities

| Shortcut | Tool | Highlights |
|----------|------|------------|
| `⌘1` / `Ctrl+1` | **JSON Formatter & Auto-Repair** | Format, minify, sort keys, validate, and auto-fix single-quoted keys/values, Python dicts (`True`/`False`/`None`), unquoted keys, trailing commas, comments, and backslash-escaped/stringified JSON |
| `⌘2` / `Ctrl+2` | **Base64 & JWT Decoder** | UTF-8 safe Base64 encode/decode, JWT header/payload/signature breakdown, and live expiration (`exp` / `iat`) status |
| `⌘3` / `Ctrl+3` | **cURL Converter** | Parse single-line or multiline cURL commands into Fetch, Axios, XHR, or Python (`requests`) |
| `⌘4` / `Ctrl+4` | **Regex Tester** | Real-time match highlighting, all 6 JS flags, numbered & named capture groups, and presets |
| `⌘5` / `Ctrl+5` | **Color Picker** | HEX/RGB/HSL conversion, saved palette, and real-time WCAG 2.1 AA/AAA contrast ratios |
| `⌘6` / `Ctrl+6` | **Markdown & Mermaid** | Live GFM split view, offline Mermaid code-to-SVG diagrams, word/reading-time stats, and HTML export |
| `⌘7` / `Ctrl+7` | **API Tester & Workflows** | CORS-free desktop HTTP proxy, nested folders/subfolders, Postman v2.1 import/export, Visual Workflows + 2x PNG export, Pinned Collection READMEs (UAT/Prod URLs + Mermaid), QA Load Test Runner, Response Diff, JWT 1-click Decoder handoff, 12 Themes, and built-in YAML/JSON Git Sync |
| `⌘8` / `Ctrl+8` | **Notes** | Resizable left notes list (search, pin, duplicate) + spacious rich-text page with H1–H4 headings, font family & size controls, bold/italic/underline/strikethrough, interactive checklists, inline code, fenced code blocks, blockquotes, and HTML export |

### Keyboard Shortcuts
- `⌘K` / `Ctrl+K` — Open **Quick Jump** Command Palette
- `⌘0` / `Ctrl+0` — Home Dashboard
- `⌘1`–`⌘8` / `Ctrl+1`–`Ctrl+8` — Jump directly to any tool
- `⌘↵` / `Ctrl+Enter` — Send active request (in API Tester)
- `⌘S` / `Ctrl+S` — Save request to collection (in API Tester)
- `⌘T` / `Ctrl+T` — New request tab (in API Tester)

---

## Privacy & Open Source

- **100% Local**: No login, no telemetry, no cloud sync required — your JSON, tokens, API requests, and notes stay on your machine.
- **Source Code & Issues**: [github.com/psudeep/dev-tool-box](https://github.com/psudeep/dev-tool-box)
- **License**: MIT
