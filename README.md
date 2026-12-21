<p align="center">
  <img src="https://raw.githubusercontent.com/psudeep/dev-tool-box/main/public/icon.png" alt="Dev Toolbox Icon" width="84" />
</p>

<h1 align="center">Dev Toolbox</h1>

<p align="center">
  A fast, offline-first developer workbench for <strong>Desktop</strong> (macOS, Windows &amp; Linux), <strong>Web</strong>, and <strong>MCP</strong> (Claude Code, Cursor &amp; AI Agents).
</p>

<p align="center">
  <a href="https://dev-tool-box.prashant-sudeep89.workers.dev"><img src="https://img.shields.io/badge/Live%20Web%20App-Try%20in%20Browser-e8955f.svg" alt="Live Web App" /></a>
  <a href="https://dev-tool-box.prashant-sudeep89.workers.dev/mcp"><img src="https://img.shields.io/badge/MCP%20Server-%2Fmcp-a78bfa.svg" alt="MCP Server" /></a>
  <a href="https://www.npmjs.com/package/dev-toolbox-cli"><img src="https://img.shields.io/npm/v/dev-toolbox-cli.svg?color=3b82f6" alt="npm version" /></a>
  <a href="https://github.com/psudeep/dev-tool-box/releases"><img src="https://img.shields.io/github/v/release/psudeep/dev-tool-box?color=34d399" alt="GitHub Release" /></a>
  <img src="https://img.shields.io/badge/license-MIT-lightgrey.svg" alt="License" />
</p>

## 🌐 Try Live in Browser or Connect via MCP

- **Live Web App:** [https://dev-tool-box.prashant-sudeep89.workers.dev](https://dev-tool-box.prashant-sudeep89.workers.dev)
- **Remote MCP Server (Streamable HTTP):** `https://dev-tool-box.prashant-sudeep89.workers.dev/mcp`

### Connect to Claude Code (1 Line)
```bash
claude mcp add --transport http dev-toolbox https://dev-tool-box.prashant-sudeep89.workers.dev/mcp
```

### Connect to Cursor / MCP Clients (`mcp.json`)
```json
{
  "mcpServers": {
    "dev-toolbox": {
      "url": "https://dev-tool-box.prashant-sudeep89.workers.dev/mcp"
    }
  }
}
```

**Exposed MCP Tools:** `json_repair_and_format` · `jwt_decode` · `base64_codec` · `curl_convert` · `regex_test` · `color_contrast_check` · `response_diff`

## 📸 Screenshots

| Home Dashboard (`⌘K` Quick Jump) | API Tester (CORS-Free) |
|---|---|
| ![Home Dashboard](https://raw.githubusercontent.com/psudeep/dev-tool-box/main/docs/screenshots/home.png) | ![API Tester](https://raw.githubusercontent.com/psudeep/dev-tool-box/main/docs/screenshots/api-tester.png) |

| JSON Formatter & Auto-Repair | Rich Developer Notes |
|---|---|
| ![JSON Formatter](https://raw.githubusercontent.com/psudeep/dev-tool-box/main/docs/screenshots/json-formatter.png) | ![Notes Workspace](https://raw.githubusercontent.com/psudeep/dev-tool-box/main/docs/screenshots/notes.png) |

## 🛠️ Features

### 📄 JSON Formatter, Validator & Auto-Repair
- Format, minify, sort keys, and validate JSON data with syntax highlighting
- One-click **Fix JSON** for single quotes, unquoted keys, Python dicts (`True`/`False`/`None`), trailing commas, comments, and backslash-escaped/stringified JSON
- Custom indentation (`2 spaces`, `4 spaces`, `Tab`) and live byte/line stats

### 🔓 Base64/JWT Decoder
- UTF-8 safe Base64 encoding and decoding
- JWT token auto-detection, header/payload/signature breakdown, and live expiration (`exp` / `iat`) badges

### 🔄 cURL Converter
- Convert single-line or multiline cURL commands to Fetch, Axios, XMLHttpRequest, or Python (`requests`)
- Preserves headers, Basic Auth, query params, and JSON payloads

### 🔍 Regex Tester
- Live safe match highlighting, numbered & named capture groups, all 6 JS flags, and common pattern presets

### 🎨 Color Picker
- Visual color picker with HEX, RGB, RGBA, HSL, and HSLA conversion
- Live WCAG 2.1 AA/AAA contrast ratio checks and saved palette management

### 📝 Markdown & Mermaid Preview
- Real-time sanitized GitHub Flavored Markdown conversion with Split, Markdown, Preview, and HTML Source modes
- Built-in offline **Mermaid Code → SVG Diagram** rendering (flowcharts, sequence diagrams, state diagrams) with SVG export
- Word/character/reading-time stats and standalone HTML export

### 🌐 API Tester, Visual Workflows & QA Suite
- CORS-free desktop HTTP proxy with multi-tab editor, **Nested Collection Folders & Subfolders** (plus direct root requests), and Postman v2.1 import/export (with Replace vs. Duplicate/Rename conflict handling)
- **Visual API Workflows Canvas (`Collections | ⚡ Flows`):** drag-and-drop chained API flows, variable extraction (`$.access_token`), QA assertions, live execution, **Create from Collection/Folder**, and **2x Retina PNG / SVG / Mermaid** export
- **Pinned Collection README Docs:** auto-generated API summary table, Auth methods, UAT & Prod Base URLs, and live **Mermaid** workflow diagrams inside every collection
- **QA & Product Load Test Runner:** configurable concurrency, ramp-up, SLA p95 & error-rate gates, body assertions, latency histogram, and Markdown / CSV / HTML executive reports
- **Side-by-Side Response Diff:** compare current responses against any Saved Response snapshot (with JSON path diff & volatile field filtering)
- **JWT Badges → 1-Click Decoder Handoff** on Bearer tokens & response tokens, inline hover/click `{{variable}}` editor, resizable History split pane, and 7-language code snippets
- **Settings, 12 Themes, Guest Account & Built-In Git Sync:** visual dark/light theme gallery, Guest-by-default account management, and in-app Git client syncing resources as **YAML or JSON** files to your GitHub repo

### 🗒️ Notes Workspace
- Resizable/collapsible left notes list (search, All/Pinned filters, pin, duplicate, delete) + spacious right rich-text editor
- Headings (H1–H4), font family & font size controls, bold/italic/underline/strikethrough, interactive checklists, inline code, fenced code blocks, blockquotes, and HTML export

## 🏗️ Project Structure

```
dev-toolbox/
├── public/                 # Static assets
│   ├── index.html         # Main HTML template
│   └── manifest.json      # Web app manifest
├── src/
│   ├── main/              # Electron main process
│   │   ├── main.js        # Main Electron process
│   │   └── preload.js     # Preload script for security
│   ├── components/        # React components
│   │   ├── Home.js        # Home page component
│   │   ├── Sidebar.js     # Navigation sidebar
│   │   ├── JsonFormatter.js
│   │   ├── Decoder.js
│   │   ├── CurlConverter.js
│   │   ├── RegexTester.js
│   │   ├── ColorPicker.js
│   │   ├── MarkdownPreview.js
│   │   └── ApiTester.js
│   ├── __tests__/         # Test files
│   │   ├── components/    # Component tests
│   │   └── setup.js       # Test setup
│   ├── App.js             # Main React app
│   ├── App.css            # App styles
│   ├── index.js           # React entry point
│   └── index.css          # Global styles
├── package.json           # Dependencies and scripts
├── jest.e2e.config.js     # E2E test configuration
└── README.md              # This file
```

## 🚀 Install & Update (macOS, Windows & Linux)

### Option 1: Install via npm (macOS, Windows & Linux)
```bash
npm install -g dev-toolbox-cli
dev-toolbox            # Installs the latest native app for your OS & launches it
dev-toolbox --update   # Updates to the latest GitHub Release
```
Or run directly without global install:
```bash
npx dev-toolbox-cli
```

### Option 2: One-Line macOS Installer (Apple Silicon & Intel)
```bash
curl -fsSL https://raw.githubusercontent.com/psudeep/dev-tool-box/main/scripts/install.sh | bash
```
Downloads the matching `arm64` or `x64` release, installs **Dev Toolbox.app** into `/Applications`, clears macOS quarantine, and installs the `dev-toolbox` CLI helper.

### Option 3: One-Line Windows Installer (PowerShell)
```powershell
irm https://raw.githubusercontent.com/psudeep/dev-tool-box/main/scripts/install.ps1 | iex
```
Downloads the latest Windows `x64` NSIS installer from GitHub Releases and installs **Dev Toolbox** silently with Desktop & Start Menu shortcuts.

### Option 4: Direct Download
Download the latest `.dmg` (macOS), `.exe` (Windows), or `.AppImage`/`.deb` (Linux) directly from [GitHub Releases](https://github.com/psudeep/dev-tool-box/releases).

### Updating Dev Toolbox
- **In-App Auto-Update Ticker (macOS & Windows)**: When a new GitHub Release is published, Dev Toolbox downloads it in the background and displays a **`Restart to Update`** pill in the top toolbar — click it to update and relaunch automatically. You can also check anytime via **Check for Updates…** or clicking the version pill (`v1.0.1`).
- **Terminal Update Command**:
  ```bash
  dev-toolbox --update
  ```
- **Uninstall**:
  ```bash
  dev-toolbox --uninstall
  ```

### Publish a New Release (Maintainers)
Pushing a `v*` tag triggers `.github/workflows/release.yml` to build and publish **macOS** (`arm64` + `x64`), **Windows** (`x64`), and **Linux** (`x64`) installers to GitHub Releases (and auto-publishes the `cli/` package to npm if `NPM_TOKEN` is set in repository secrets):
```bash
npm run release:patch   # bumps root + cli patch version, tags vX.Y.Z, pushes tag
npm run release:minor   # bumps root + cli minor version, tags vX.Y.Z, pushes tag
npm run publish:npm     # manually publish cli/ package to npm (requires `npm login`)
```

## 🛠️ Local Development

### Prerequisites

- Node.js 18.x or higher
- npm 9.x or higher

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/psudeep/dev-tool-box.git
   cd dev-tool-box
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Start development server**
   ```bash
   npm run dev
   ```

   This will start both the React development server and Electron app.

## 📋 Available Scripts

### Development
```bash
# Start development environment (React + Electron)
npm run dev

# Start only React development server
npm run start-renderer

# Start only Electron (requires React server to be running)
npm start
```

### Building
```bash
# Build React app for production
npm run build

# Build Electron app for current platform
npm run build-electron

# Build for all platforms (Windows, macOS, Linux)
npm run build-all

# Build without publishing
npm run dist

# Package app without installer
npm run pack
```

### Testing
```bash
# Run React component tests
npm test

# Run E2E tests
npm run test:e2e

# Run all tests with coverage
npm test -- --coverage
```

### Publishing
```bash
# Build and publish to GitHub Releases
npm run publish
```

## 🧪 Testing

The project includes comprehensive testing setup:

### Unit Tests
- React component testing with React Testing Library
- Jest configuration for modern JavaScript features
- Mocked Electron APIs for testing

### E2E Tests
- End-to-end testing setup with custom configuration
- Integration tests for complete user workflows

### Running Tests
```bash
# Interactive test runner
npm test

# Run tests once
npm test -- --watchAll=false

# Run with coverage report
npm test -- --coverage --watchAll=false

# Run E2E tests
npm run test:e2e
```

## 📦 Building for Production

### Single Platform
```bash
# Build for current platform
npm run build-electron
```

### Multi-Platform
```bash
# Build for all platforms
npm run build-all
```

### Platform-Specific Builds
```bash
# macOS only
npm run build && npx electron-builder --mac

# Windows only
npm run build && npx electron-builder --win

# Linux only
npm run build && npx electron-builder --linux
```

## 🔧 Configuration

### Electron Builder Configuration
The app is configured to build for multiple platforms with the following output formats:

- **macOS**: DMG installer with support for both Intel and Apple Silicon
- **Windows**: NSIS installer for x64 and x86 architectures
- **Linux**: AppImage and DEB packages for x64

### Development Configuration
- Hot reload enabled for development
- DevTools automatically opened in development mode
- Secure context isolation enabled
- Node integration disabled for security

## 🛡️ Security

This application follows Electron security best practices:

- Context isolation enabled
- Node integration disabled in renderer
- Remote module disabled
- Preload scripts for secure IPC communication
- Input sanitization for all user data

## 🔄 Auto-Updates

The application supports automatic updates through electron-builder's built-in update mechanism. Updates are distributed through GitHub Releases.

## 🎨 Customization

### Themes
The application supports both light and dark modes across all tools. Theme preference is maintained per-tool basis.

### Adding New Tools
To add a new tool:

1. Create a new component in `src/components/`
2. Add the route in `src/App.js`
3. Update the sidebar navigation in `src/components/Sidebar.js`
4. Add any necessary dependencies to `package.json`

## 📱 Platform-Specific Features

### macOS
- Native menu bar integration
- Keyboard shortcuts follow macOS conventions
- Proper window management

### Windows
- Native Windows installer
- Start menu integration
- Windows-specific keyboard shortcuts

### Linux
- AppImage for universal compatibility
- DEB package for Debian-based distributions
- Desktop file integration

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Development Guidelines
- Follow React best practices
- Maintain consistent code style
- Add tests for new features
- Update documentation as needed

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- [Electron](https://electronjs.org/) - Framework for desktop apps
- [React](https://reactjs.org/) - UI library
- [CodeMirror](https://codemirror.net/) - Code editor component
- [Marked](https://marked.js.org/) - Markdown parser
- [Axios](https://axios-http.com/) - HTTP client
- [React Color](https://casesandberg.github.io/react-color/) - Color picker component

## 🐛 Bug Reports

If you find a bug, please create an issue on GitHub with:
- Description of the bug
- Steps to reproduce
- Expected vs actual behavior
- Screenshots (if applicable)
- System information (OS, version, etc.)

## 💡 Feature Requests

Feature requests are welcome! Please create an issue with:
- Clear description of the feature
- Use case and benefits
- Any implementation suggestions

## 📞 Support

For support and questions:
- Create an issue on GitHub
- Check existing documentation
- Review common troubleshooting steps

---

**Built with ❤️ by developers, for developers** 