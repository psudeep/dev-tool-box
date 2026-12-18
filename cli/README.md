# Dev Toolbox

Cross-platform CLI installer and launcher for **[Dev Toolbox](https://github.com/psudeep/dev-tool-box)** — an offline-first desktop workbench for developers on **macOS, Windows, and Linux**.

## Install & Run via npm

```bash
# Install globally (works on macOS, Windows, and Linux)
npm install -g dev-toolbox-cli

# Launch Dev Toolbox (auto-downloads the native desktop app on first run)
dev-toolbox

# Update to the latest release
dev-toolbox --update
```

Or run directly with `npx`:

```bash
npx dev-toolbox-cli
```

## Included Utilities
1. **API Tester** — CORS-free desktop REST client with Collections, Environments, Postman v2.1 import/export, response caching & snapshots, inline `{{variable}}` editor, and 7-language snippets
2. **JSON Formatter & Auto-Repair** — Format, minify, sort keys, and auto-fix single quotes, unquoted keys, Python dicts, and backslash-escaped JSON
3. **Base64 / JWT Decoder** — UTF-8 safe Base64 and JWT claim/expiration inspector
4. **cURL Converter** — Convert multiline cURL commands to Fetch, Axios, XHR, or Python
5. **Regex Tester** — Live safe match highlighting and capture groups
6. **Color Picker** — HEX/RGB/HSL conversion with live WCAG AA/AAA contrast ratios
7. **Markdown Preview** — Live GFM split preview and HTML export
8. **Notes** — Rich developer notes workspace with sidebar list, checklists, code blocks, quotes, and typography controls
