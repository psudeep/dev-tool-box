#!/usr/bin/env bash
set -euo pipefail

REPO="psudeep/dev-tool-box"
APP_NAME="Dev Toolbox"
INSTALL_DIR="/Applications"
APP_PATH="${INSTALL_DIR}/${APP_NAME}.app"
CLI_NAME="dev-toolbox"

MODE="install"
REQUESTED_VERSION=""
FORCE=0
OPEN_AFTER=1

while [[ $# -gt 0 ]]; do
  case "$1" in
    --update|-u)
      MODE="update"
      shift
      ;;
    --force|-f)
      FORCE=1
      shift
      ;;
    --version|-v)
      REQUESTED_VERSION="${2:-}"
      shift 2
      ;;
    --no-open)
      OPEN_AFTER=0
      shift
      ;;
    --uninstall)
      MODE="uninstall"
      shift
      ;;
    --help|-h)
      cat <<'HELP'
Dev Toolbox macOS Installer & Updater

Usage:
  Install:   curl -fsSL https://raw.githubusercontent.com/psudeep/dev-tool-box/main/scripts/install.sh | bash
  Update:    curl -fsSL https://raw.githubusercontent.com/psudeep/dev-tool-box/main/scripts/install.sh | bash -s -- --update
  Version:   ... | bash -s -- --version v1.0.1
  Force:     ... | bash -s -- --force
  Uninstall: ... | bash -s -- --uninstall
HELP
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "Error: This installer currently supports macOS only." >&2
  echo "Download Windows/Linux installers from: https://github.com/${REPO}/releases" >&2
  exit 1
fi

run_maybe_sudo() {
  if [[ -w "$INSTALL_DIR" ]]; then
    "$@"
  else
    sudo "$@"
  fi
}

if [[ "$MODE" == "uninstall" ]]; then
  echo "Uninstalling ${APP_NAME}..."
  osascript -e "tell application \"${APP_NAME}\" to quit" >/dev/null 2>&1 || true
  sleep 1
  if [[ -d "$APP_PATH" ]]; then
    run_maybe_sudo rm -rf "$APP_PATH"
    echo "Removed ${APP_PATH}"
  fi
  for bin_dir in /usr/local/bin /opt/homebrew/bin "${HOME}/.local/bin"; do
    if [[ -f "${bin_dir}/${CLI_NAME}" ]]; then
      rm -f "${bin_dir}/${CLI_NAME}" 2>/dev/null || sudo rm -f "${bin_dir}/${CLI_NAME}" || true
      echo "Removed ${bin_dir}/${CLI_NAME}"
    fi
  done
  echo "Uninstall complete."
  exit 0
fi

# Detect architecture
UNAME_ARCH="$(uname -m)"
if [[ "$UNAME_ARCH" == "arm64" ]]; then
  ARCH="arm64"
else
  ARCH="x64"
fi

# Check installed version if present
INSTALLED_VERSION=""
if [[ -f "${APP_PATH}/Contents/Info.plist" ]]; then
  INSTALLED_VERSION="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "${APP_PATH}/Contents/Info.plist" 2>/dev/null || true)"
fi

if [[ -n "$REQUESTED_VERSION" ]]; then
  TAG="${REQUESTED_VERSION}"
  [[ "$TAG" != v* ]] && TAG="v${TAG}"
  API_URL="https://api.github.com/repos/${REPO}/releases/tags/${TAG}"
else
  API_URL="https://api.github.com/repos/${REPO}/releases/latest"
fi

echo "Checking GitHub Releases (${REPO}, arch: ${ARCH})..."
CURL_HEADERS=(-H "Accept: application/vnd.github+json" -H "User-Agent: Dev-Toolbox-Installer")
if [[ -n "${GH_TOKEN:-}" ]]; then
  CURL_HEADERS+=(-H "Authorization: Bearer ${GH_TOKEN}")
fi

RELEASE_JSON="$(curl -fsSL "${CURL_HEADERS[@]}" "$API_URL" 2>/dev/null || true)"
if [[ -z "$RELEASE_JSON" ]]; then
  echo "Error: Could not fetch release metadata from ${API_URL}." >&2
  echo "Ensure a GitHub Release has been published (e.g. via 'npm run release:patch')." >&2
  exit 1
fi

PARSED="$(python3 - "$ARCH" <<'PYEOF' <<<"$RELEASE_JSON"
import json, sys

arch = sys.argv[1]
data = json.load(sys.stdin)
tag = data.get("tag_name", "")
version = tag.lstrip("vV")
assets = data.get("assets", [])

zips = [a for a in assets if a.get("name", "").lower().endswith(".zip")]
dmgs = [a for a in assets if a.get("name", "").lower().endswith(".dmg")]

def pick(lst):
    for a in lst:
        if arch in a["name"].lower():
            return a
    for a in lst:
        if "universal" in a["name"].lower():
            return a
    if arch == "x64":
        for a in lst:
            if "arm64" not in a["name"].lower():
                return a
    return lst[0] if lst else None

chosen = pick(zips) or pick(dmgs)
if not chosen:
    print(f"{version}\t\t")
else:
    print(f"{version}\t{chosen['name']}\t{chosen['browser_download_url']}")
PYEOF
)"

LATEST_VERSION="$(cut -f1 <<<"$PARSED")"
ASSET_NAME="$(cut -f2 <<<"$PARSED")"
ASSET_URL="$(cut -f3 <<<"$PARSED")"

if [[ -z "$LATEST_VERSION" || -z "$ASSET_URL" ]]; then
  echo "Error: No macOS (${ARCH}) release asset found in latest release." >&2
  echo "Check releases at: https://github.com/${REPO}/releases" >&2
  exit 1
fi

if [[ -n "$INSTALLED_VERSION" && "$INSTALLED_VERSION" == "$LATEST_VERSION" && "$FORCE" -eq 0 ]]; then
  echo "${APP_NAME} v${INSTALLED_VERSION} is already up to date!"
  exit 0
fi

if [[ -n "$INSTALLED_VERSION" ]]; then
  echo "Updating ${APP_NAME}: v${INSTALLED_VERSION} -> v${LATEST_VERSION}"
else
  echo "Installing ${APP_NAME} v${LATEST_VERSION} (${ARCH})..."
fi

TMP_DIR="$(mktemp -d /tmp/dev-toolbox-install.XXXXXX)"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

ARCHIVE_PATH="${TMP_DIR}/${ASSET_NAME}"
echo "Downloading ${ASSET_NAME}..."
curl -fL --progress-bar "$ASSET_URL" -o "$ARCHIVE_PATH"

STAGED_APP=""
if [[ "$ASSET_NAME" == *.zip ]]; then
  EXTRACT_DIR="${TMP_DIR}/extracted"
  mkdir -p "$EXTRACT_DIR"
  echo "Extracting archive..."
  ditto -xk "$ARCHIVE_PATH" "$EXTRACT_DIR"
  STAGED_APP="$(find "$EXTRACT_DIR" -maxdepth 2 -name "*.app" | head -n 1)"
elif [[ "$ASSET_NAME" == *.dmg ]]; then
  MOUNT_DIR="${TMP_DIR}/mnt"
  mkdir -p "$MOUNT_DIR"
  echo "Mounting DMG..."
  hdiutil attach "$ARCHIVE_PATH" -mountpoint "$MOUNT_DIR" -nobrowse -quiet
  SRC_APP="$(find "$MOUNT_DIR" -maxdepth 2 -name "*.app" | head -n 1)"
  if [[ -n "$SRC_APP" ]]; then
    STAGED_APP="${TMP_DIR}/${APP_NAME}.app"
    ditto "$SRC_APP" "$STAGED_APP"
  fi
  hdiutil detach "$MOUNT_DIR" -quiet || true
fi

if [[ -z "$STAGED_APP" || ! -d "$STAGED_APP" ]]; then
  echo "Error: Could not locate ${APP_NAME}.app inside downloaded archive." >&2
  exit 1
fi

# Quit running app gracefully before replacing
if pgrep -x "$APP_NAME" >/dev/null 2>&1; then
  echo "Closing running ${APP_NAME}..."
  osascript -e "tell application \"${APP_NAME}\" to quit" >/dev/null 2>&1 || true
  for _ in $(seq 1 25); do
    pgrep -x "$APP_NAME" >/dev/null 2>&1 || break
    sleep 0.2
  done
fi

BACKUP_PATH="${APP_PATH}.backup.$$"
if [[ -d "$APP_PATH" ]]; then
  run_maybe_sudo mv "$APP_PATH" "$BACKUP_PATH"
fi

if run_maybe_sudo mv "$STAGED_APP" "$APP_PATH"; then
  run_maybe_sudo xattr -dr com.apple.quarantine "$APP_PATH" >/dev/null 2>&1 || true
  [[ -d "$BACKUP_PATH" ]] && run_maybe_sudo rm -rf "$BACKUP_PATH" || true
else
  [[ -d "$BACKUP_PATH" ]] && run_maybe_sudo mv "$BACKUP_PATH" "$APP_PATH" || true
  echo "Error: Failed to install into ${APP_PATH}." >&2
  exit 1
fi

# Install lightweight CLI helper so user can run `dev-toolbox` or `dev-toolbox --update`
CLI_DIR=""
if [[ -d "/opt/homebrew/bin" && -w "/opt/homebrew/bin" ]]; then
  CLI_DIR="/opt/homebrew/bin"
elif [[ -d "/usr/local/bin" && -w "/usr/local/bin" ]]; then
  CLI_DIR="/usr/local/bin"
else
  CLI_DIR="${HOME}/.local/bin"
  mkdir -p "$CLI_DIR"
fi

CLI_PATH="${CLI_DIR}/${CLI_NAME}"
cat >"$CLI_PATH" <<EOF
#!/usr/bin/env bash
set -euo pipefail
case "\${1:-}" in
  --update|-u)
    shift
    curl -fsSL "https://raw.githubusercontent.com/${REPO}/main/scripts/install.sh" | bash -s -- --update "\$@"
    ;;
  --uninstall)
    curl -fsSL "https://raw.githubusercontent.com/${REPO}/main/scripts/install.sh" | bash -s -- --uninstall
    ;;
  --version|-v)
    /usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "${APP_PATH}/Contents/Info.plist"
    ;;
  *)
    open -a "${APP_PATH}"
    ;;
esac
EOF
chmod +x "$CLI_PATH"

echo ""
echo "✓ ${APP_NAME} v${LATEST_VERSION} installed to ${APP_PATH}"
echo "  Launch:  open -a \"${APP_NAME}\"  (or run: ${CLI_NAME})"
echo "  Update:  ${CLI_NAME} --update"

if [[ "$OPEN_AFTER" -eq 1 ]]; then
  open -a "$APP_PATH"
fi
