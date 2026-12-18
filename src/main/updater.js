const https = require('https');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { shell } = require('electron');

const REPO_OWNER = 'psudeep';
const REPO_NAME = 'dev-tool-box';
const RELEASES_API = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
const RELEASES_PAGE = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`;
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000; // 4 hours

function normalizeVersion(v) {
  return String(v || '0.0.0').trim().replace(/^v/i, '');
}

function compareVersions(a, b) {
  const pa = normalizeVersion(a).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersion(b).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

function selectAssetForPlatform(assets, platform = process.platform, arch = process.arch) {
  if (!Array.isArray(assets) || assets.length === 0) return null;

  if (platform === 'darwin') {
    const isArm = arch === 'arm64';
    const archToken = isArm ? 'arm64' : 'x64';
    const zips = assets.filter((a) => /\.zip$/i.test(a.name));
    const dmgs = assets.filter((a) => /\.dmg$/i.test(a.name));

    const matchArch = (list) =>
      list.find((a) => a.name.toLowerCase().includes(archToken)) ||
      list.find((a) => a.name.toLowerCase().includes('universal')) ||
      (!isArm ? list.find((a) => !a.name.toLowerCase().includes('arm64')) : null);

    return matchArch(zips) || matchArch(dmgs) || zips[0] || dmgs[0] || null;
  }

  if (platform === 'win32') {
    return assets.find((a) => /\.exe$/i.test(a.name)) || null;
  }

  return (
    assets.find((a) => /\.AppImage$/i.test(a.name)) ||
    assets.find((a) => /\.deb$/i.test(a.name)) ||
    null
  );
}

function resolveRunningMacAppPath(execPath = process.execPath) {
  const idx = execPath.indexOf('.app/');
  if (idx === -1) return null;
  const bundlePath = execPath.slice(0, idx + 4);
  // Don't overwrite the bare Electron dev binary inside node_modules
  if (bundlePath.includes('node_modules')) return null;
  return bundlePath;
}

function shellQuote(str) {
  return `'${String(str).replace(/'/g, `'\\''`)}'`;
}

function execFileAsync(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message));
      else resolve(stdout);
    });
  });
}

function fetchJson(url, version, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const headers = {
      'User-Agent': `Dev-Toolbox/${version}`,
      Accept: 'application/vnd.github+json',
    };
    if (process.env.GH_TOKEN) {
      headers.Authorization = `Bearer ${process.env.GH_TOKEN}`;
    }

    const req = https.get(url, { headers, timeout: 15000 }, (res) => {
      const code = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(code) && res.headers.location && redirectsLeft > 0) {
        res.resume();
        const nextUrl = new URL(res.headers.location, url).toString();
        fetchJson(nextUrl, version, redirectsLeft - 1).then(resolve, reject);
        return;
      }

      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf-8');
        if (code === 404) {
          resolve(null);
          return;
        }
        if (code < 200 || code >= 300) {
          reject(new Error(`GitHub API responded with HTTP ${code}`));
          return;
        }
        try {
          resolve(JSON.parse(text));
        } catch (err) {
          reject(new Error(`Invalid JSON from GitHub API: ${err.message}`));
        }
      });
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Update check timed out'));
    });
  });
}

function downloadFileWithProgress(url, destPath, version, onProgress, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') {
      reject(new Error('Refusing non-HTTPS update download'));
      return;
    }

    const headers = {
      'User-Agent': `Dev-Toolbox/${version}`,
      Accept: 'application/octet-stream',
    };
    if (process.env.GH_TOKEN && parsed.hostname === 'api.github.com') {
      headers.Authorization = `Bearer ${process.env.GH_TOKEN}`;
    }

    const req = https.get(url, { headers, timeout: 60000 }, (res) => {
      const code = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(code) && res.headers.location && redirectsLeft > 0) {
        res.resume();
        const nextUrl = new URL(res.headers.location, url).toString();
        downloadFileWithProgress(nextUrl, destPath, version, onProgress, redirectsLeft - 1).then(
          resolve,
          reject
        );
        return;
      }

      if (code < 200 || code >= 300) {
        res.resume();
        reject(new Error(`Download failed with HTTP ${code}`));
        return;
      }

      const total = parseInt(res.headers['content-length'] || '0', 10) || 0;
      let transferred = 0;
      let lastEmit = 0;

      const fileStream = fs.createWriteStream(destPath);
      res.on('data', (chunk) => {
        transferred += chunk.length;
        const now = Date.now();
        if (now - lastEmit > 120 || transferred === total) {
          lastEmit = now;
          const percent = total > 0 ? Math.min(100, Math.round((transferred / total) * 100)) : 0;
          onProgress({ percent, transferred, total });
        }
      });

      res.pipe(fileStream);

      fileStream.on('finish', () => {
        fileStream.close(() => resolve(destPath));
      });
      fileStream.on('error', (err) => {
        fs.unlink(destPath, () => {});
        reject(err);
      });
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Update download timed out'));
    });
  });
}

function createUpdater({ app, isDev, sendStatus }) {
  let state = {
    status: 'idle', // idle | checking | available | downloading | downloaded | up-to-date | error
    currentVersion: app.getVersion(),
    version: null,
    releaseUrl: RELEASES_PAGE,
    releaseNotes: '',
    assetName: null,
    assetUrl: null,
    percent: 0,
    canAutoInstall: false,
    stagedAppPath: null,
    stageRoot: null,
    simulated: false,
    message: '',
  };

  let intervalHandle = null;

  const emit = (patch) => {
    state = { ...state, ...patch, currentVersion: app.getVersion() };
    const publicState = {
      status: state.status,
      currentVersion: state.currentVersion,
      version: state.version,
      releaseUrl: state.releaseUrl,
      releaseNotes: state.releaseNotes,
      assetName: state.assetName,
      percent: state.percent,
      canAutoInstall: state.canAutoInstall,
      simulated: state.simulated,
      message: state.message,
    };
    sendStatus(publicState);
    return publicState;
  };

  const downloadUpdate = async () => {
    if (state.simulated) {
      let pct = 0;
      emit({ status: 'downloading', percent: 0, message: '' });
      await new Promise((resolve) => {
        const timer = setInterval(() => {
          pct += 25;
          if (pct >= 100) {
            clearInterval(timer);
            emit({
              status: 'downloaded',
              percent: 100,
              canAutoInstall: true,
              message: 'Ready to restart and update (preview)',
            });
            resolve();
          } else {
            emit({ status: 'downloading', percent: pct });
          }
        }, 250);
      });
      return getState();
    }

    if (!state.assetUrl || !state.version) {
      shell.openExternal(state.releaseUrl || RELEASES_PAGE);
      return getState();
    }

    const isMacAuto =
      process.platform === 'darwin' &&
      Boolean(resolveRunningMacAppPath()) &&
      /\.zip$/i.test(state.assetName || '');
    const isWinAuto =
      process.platform === 'win32' &&
      !isDev &&
      /\.exe$/i.test(state.assetName || '');

    // If not running as a packaged macOS/Windows build with a matching asset, open release page cleanly
    if (!isMacAuto && !isWinAuto) {
      shell.openExternal(state.releaseUrl || RELEASES_PAGE);
      return getState();
    }

    const stageRoot = path.join(os.tmpdir(), `dev-toolbox-update-${state.version}-${Date.now()}`);
    const archivePath = path.join(stageRoot, state.assetName || (isWinAuto ? 'setup.exe' : 'update.zip'));
    const extractDir = path.join(stageRoot, 'extracted');

    try {
      fs.mkdirSync(isWinAuto ? stageRoot : extractDir, { recursive: true });
      emit({ status: 'downloading', percent: 0, message: '', stageRoot });

      await downloadFileWithProgress(
        state.assetUrl,
        archivePath,
        state.currentVersion,
        ({ percent }) => {
          emit({ status: 'downloading', percent });
        }
      );

      if (isWinAuto) {
        emit({
          status: 'downloaded',
          percent: 100,
          stagedAppPath: archivePath,
          canAutoInstall: true,
          message: `Version ${state.version} is ready to install`,
        });
        return getState();
      }

      // Extract with macOS ditto so symlinks, frameworks, and bundle metadata remain intact
      await execFileAsync('ditto', ['-xk', archivePath, extractDir]);

      // Find the extracted .app bundle
      const entries = fs.readdirSync(extractDir);
      const appEntry = entries.find((e) => e.endsWith('.app'));
      if (!appEntry) {
        throw new Error('Downloaded archive does not contain a .app bundle');
      }
      const stagedAppPath = path.join(extractDir, appEntry);

      // Clear macOS quarantine flag on staged bundle (ignore if absent)
      try {
        await execFileAsync('xattr', ['-dr', 'com.apple.quarantine', stagedAppPath]);
      } catch {
        // Not quarantined
      }

      emit({
        status: 'downloaded',
        percent: 100,
        stagedAppPath,
        canAutoInstall: true,
        message: `Version ${state.version} is ready to install`,
      });
    } catch (err) {
      emit({
        status: 'error',
        message: err.message || 'Failed to download update',
      });
    }

    return getState();
  };

  const checkForUpdates = async ({ silent = false, autoDownload = true } = {}) => {
    if (state.status === 'downloading') return getState();

    if (!silent) {
      emit({ status: 'checking', message: '', simulated: false });
    }

    try {
      const release = await fetchJson(RELEASES_API, app.getVersion());
      if (!release || !release.tag_name || release.draft || release.prerelease) {
        if (!silent) {
          emit({
            status: 'up-to-date',
            version: app.getVersion(),
            message: `You are on the latest version (v${app.getVersion()})`,
          });
        }
        return getState();
      }

      const latestVersion = normalizeVersion(release.tag_name);
      const currentVersion = normalizeVersion(app.getVersion());

      if (compareVersions(latestVersion, currentVersion) <= 0) {
        if (!silent) {
          emit({
            status: 'up-to-date',
            version: latestVersion,
            message: `Dev Toolbox v${currentVersion} is up to date`,
          });
        }
        return getState();
      }

      const asset = selectAssetForPlatform(release.assets);
      const runningMacApp = process.platform === 'darwin' ? resolveRunningMacAppPath() : null;
      const canAutoInstall = Boolean(
        (runningMacApp && asset && /\.zip$/i.test(asset.name)) ||
        (process.platform === 'win32' && !isDev && asset && /\.exe$/i.test(asset.name))
      );

      emit({
        status: 'available',
        version: latestVersion,
        releaseUrl: release.html_url || RELEASES_PAGE,
        releaseNotes: (release.body || '').slice(0, 600),
        assetName: asset?.name || null,
        assetUrl: asset?.browser_download_url || null,
        percent: 0,
        canAutoInstall,
        simulated: false,
        message: `Dev Toolbox v${latestVersion} is available`,
      });

      // Auto-download silently in background on packaged macOS builds so user sees "Restart to Update"
      if (autoDownload && !isDev && canAutoInstall) {
        await downloadUpdate();
      }
    } catch (err) {
      if (!silent) {
        emit({
          status: 'error',
          message: err.message || 'Unable to check for updates',
        });
      }
    }

    return getState();
  };

  const quitAndInstall = () => {
    if (state.simulated) {
      emit({
        status: 'up-to-date',
        simulated: false,
        version: state.version,
        message: 'Preview complete — in packaged builds this swaps the .app and relaunches',
      });
      return { ok: true, simulated: true };
    }

    // Windows NSIS silent upgrade + relaunch
    if (process.platform === 'win32') {
      if (!state.stagedAppPath || !fs.existsSync(state.stagedAppPath)) {
        shell.openExternal(state.releaseUrl || RELEASES_PAGE);
        return { ok: false, openedBrowser: true };
      }
      const child = spawn(state.stagedAppPath, ['/S', '--updated'], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      app.quit();
      return { ok: true };
    }

    const targetAppPath = resolveRunningMacAppPath();
    if (
      !targetAppPath ||
      !state.stagedAppPath ||
      !fs.existsSync(state.stagedAppPath) ||
      /["`$;\n\r]/.test(targetAppPath) ||
      /["`$;\n\r]/.test(state.stagedAppPath)
    ) {
      shell.openExternal(state.releaseUrl || RELEASES_PAGE);
      return { ok: false, openedBrowser: true };
    }

    const backupAppPath = `${targetAppPath}.backup-${Date.now()}`;
    const scriptPath = path.join(os.tmpdir(), `dev-toolbox-apply-update-${Date.now()}.sh`);

    const script = `#!/bin/bash
set -e
PID=${process.pid}
TARGET=${shellQuote(targetAppPath)}
STAGED=${shellQuote(state.stagedAppPath)}
BACKUP=${shellQuote(backupAppPath)}
STAGE_ROOT=${shellQuote(state.stageRoot || '')}

# Wait up to 15s for Electron process to exit cleanly
for i in $(seq 1 75); do
  if ! kill -0 "$PID" 2>/dev/null; then
    break
  fi
  sleep 0.2
done

# Swap app bundle atomically with rollback on failure
if mv "$TARGET" "$BACKUP" 2>/dev/null; then
  if mv "$STAGED" "$TARGET" 2>/dev/null; then
    xattr -dr com.apple.quarantine "$TARGET" 2>/dev/null || true
    rm -rf "$BACKUP" 2>/dev/null || true
  else
    mv "$BACKUP" "$TARGET" 2>/dev/null || true
    exit 1
  fi
else
  # If /Applications requires elevation, prompt via native macOS dialog
  osascript -e "do shell script \\"mv '$TARGET' '$BACKUP' && mv '$STAGED' '$TARGET' && xattr -dr com.apple.quarantine '$TARGET' && rm -rf '$BACKUP'\\" with administrator privileges" || exit 1
fi

open -n "$TARGET"
[ -n "$STAGE_ROOT" ] && rm -rf "$STAGE_ROOT" 2>/dev/null || true
rm -f "$0" 2>/dev/null || true
`;

    fs.writeFileSync(scriptPath, script, { mode: 0o755 });

    const child = spawn('/bin/bash', [scriptPath], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();

    app.quit();
    return { ok: true };
  };

  const simulateUpdate = () => {
    const nextPatch = normalizeVersion(app.getVersion())
      .split('.')
      .map((n, idx) => (idx === 2 ? (parseInt(n, 10) || 0) + 1 : parseInt(n, 10) || 0))
      .join('.');
    return emit({
      status: 'available',
      version: nextPatch,
      releaseUrl: RELEASES_PAGE,
      releaseNotes: 'Preview of the in-app update & Restart to Update ticker.',
      canAutoInstall: true,
      simulated: true,
      percent: 0,
      message: `Dev Toolbox v${nextPatch} is available (preview)`,
    });
  };

  const getState = () => ({
    status: state.status,
    currentVersion: app.getVersion(),
    version: state.version,
    releaseUrl: state.releaseUrl,
    releaseNotes: state.releaseNotes,
    assetName: state.assetName,
    percent: state.percent,
    canAutoInstall: state.canAutoInstall,
    simulated: state.simulated,
    message: state.message,
  });

  const startAutoCheck = () => {
    // Check quietly 4s after launch and every 4 hours while app stays open
    setTimeout(() => {
      checkForUpdates({ silent: true, autoDownload: true });
    }, 4000);

    intervalHandle = setInterval(() => {
      checkForUpdates({ silent: true, autoDownload: true });
    }, CHECK_INTERVAL_MS);
  };

  const stopAutoCheck = () => {
    if (intervalHandle) {
      clearInterval(intervalHandle);
      intervalHandle = null;
    }
  };

  return {
    checkForUpdates,
    downloadUpdate,
    quitAndInstall,
    simulateUpdate,
    getState,
    startAutoCheck,
    stopAutoCheck,
  };
}

module.exports = {
  createUpdater,
  compareVersions,
  normalizeVersion,
  selectAssetForPlatform,
  resolveRunningMacAppPath,
};
