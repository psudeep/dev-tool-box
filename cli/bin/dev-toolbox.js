#!/usr/bin/env node
'use strict';

const https = require('https');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const pkg = require('../package.json');

const REPO = 'psudeep/dev-tool-box';
const APP_NAME = 'Dev Toolbox';
const RELEASES_API = `https://api.github.com/repos/${REPO}/releases/latest`;
const RELEASES_PAGE = `https://github.com/${REPO}/releases`;

function printHelp() {
  console.log(`Dev Toolbox CLI v${pkg.version} — Cross-platform installer & launcher

Usage:
  dev-toolbox              Install (if needed) and launch Dev Toolbox
  dev-toolbox --install    Install or reinstall the latest desktop release
  dev-toolbox --update     Check GitHub Releases and update to latest version
  dev-toolbox --version    Show CLI and installed desktop app version
  dev-toolbox --uninstall  Remove Dev Toolbox from this machine
  dev-toolbox --help       Show this help message

Supports macOS (arm64 & x64), Windows (x64), and Linux (x64 AppImage).`);
}

function getInstalledPaths() {
  if (process.platform === 'darwin') {
    return {
      appPath: `/Applications/${APP_NAME}.app`,
      plistPath: `/Applications/${APP_NAME}.app/Contents/Info.plist`,
    };
  }
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const candidates = [
      path.join(localAppData, 'Programs', 'Dev Toolbox', 'Dev Toolbox.exe'),
      path.join(localAppData, 'Programs', 'dev-toolbox', 'Dev Toolbox.exe'),
    ];
    const found = candidates.find((p) => fs.existsSync(p)) || candidates[0];
    return { appPath: found, candidates };
  }
  const appDir = path.join(os.homedir(), '.local', 'share', 'dev-toolbox');
  return {
    appDir,
    appPath: path.join(appDir, 'Dev-Toolbox.AppImage'),
    versionFile: path.join(appDir, 'version.txt'),
  };
}

function getInstalledVersion() {
  const paths = getInstalledPaths();
  try {
    if (process.platform === 'darwin' && fs.existsSync(paths.plistPath)) {
      return execFileSync(
        '/usr/libexec/PlistBuddy',
        ['-c', 'Print :CFBundleShortVersionString', paths.plistPath],
        { encoding: 'utf8' }
      ).trim();
    }
    if (process.platform === 'win32' && fs.existsSync(paths.appPath)) {
      const out = execFileSync(
        'powershell.exe',
        ['-NoProfile', '-Command', `(Get-Item "${paths.appPath}").VersionInfo.ProductVersion`],
        { encoding: 'utf8' }
      ).trim();
      return out || 'installed';
    }
    if (process.platform === 'linux' && fs.existsSync(paths.versionFile)) {
      return fs.readFileSync(paths.versionFile, 'utf8').trim();
    }
  } catch {
    // Ignore read errors
  }
  return null;
}

function isAppInstalled() {
  const { appPath } = getInstalledPaths();
  return fs.existsSync(appPath);
}

function fetchJson(url, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const headers = {
      'User-Agent': `Dev-Toolbox-CLI/${pkg.version}`,
      Accept: 'application/vnd.github+json',
    };
    if (process.env.GH_TOKEN) {
      headers.Authorization = `Bearer ${process.env.GH_TOKEN}`;
    }

    const req = https.get(url, { headers, timeout: 20000 }, (res) => {
      const code = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(code) && res.headers.location && redirectsLeft > 0) {
        res.resume();
        return fetchJson(new URL(res.headers.location, url).toString(), redirectsLeft - 1).then(resolve, reject);
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        if (code < 200 || code >= 300) {
          return reject(new Error(`GitHub API returned HTTP ${code}`));
        }
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timed out'));
    });
  });
}

function downloadFile(url, destPath, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') {
      return reject(new Error('Only HTTPS downloads are permitted'));
    }

    const req = https.get(url, { headers: { 'User-Agent': `Dev-Toolbox-CLI/${pkg.version}` }, timeout: 120000 }, (res) => {
      const code = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(code) && res.headers.location && redirectsLeft > 0) {
        res.resume();
        return downloadFile(new URL(res.headers.location, url).toString(), destPath, redirectsLeft - 1).then(resolve, reject);
      }
      if (code < 200 || code >= 300) {
        res.resume();
        return reject(new Error(`Download failed with HTTP ${code}`));
      }

      const total = parseInt(res.headers['content-length'] || '0', 10) || 0;
      let received = 0;
      let lastPct = -1;
      const out = fs.createWriteStream(destPath);

      res.on('data', (chunk) => {
        received += chunk.length;
        if (total > 0) {
          const pct = Math.min(100, Math.floor((received / total) * 100));
          if (pct !== lastPct && pct % 5 === 0) {
            lastPct = pct;
            process.stdout.write(`\rDownloading... ${pct}%`);
          }
        }
      });

      res.pipe(out);
      out.on('finish', () => {
        process.stdout.write('\rDownloading... 100%\n');
        out.close(() => resolve(destPath));
      });
      out.on('error', (err) => {
        fs.unlink(destPath, () => {});
        reject(err);
      });
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Download timed out'));
    });
  });
}

function selectAsset(assets) {
  if (!Array.isArray(assets)) return null;
  if (process.platform === 'darwin') {
    const archToken = process.arch === 'arm64' ? 'arm64' : 'x64';
    const zips = assets.filter((a) => /\.zip$/i.test(a.name));
    return (
      zips.find((a) => a.name.toLowerCase().includes(archToken)) ||
      zips.find((a) => a.name.toLowerCase().includes('universal')) ||
      zips[0] ||
      null
    );
  }
  if (process.platform === 'win32') {
    const exes = assets.filter((a) => /\.exe$/i.test(a.name));
    return exes.find((a) => /setup|x64/i.test(a.name)) || exes[0] || null;
  }
  const appImages = assets.filter((a) => /\.AppImage$/i.test(a.name));
  return appImages[0] || null;
}

function launchApp() {
  const { appPath } = getInstalledPaths();
  if (!fs.existsSync(appPath)) {
    console.error(`Error: ${APP_NAME} is not installed at ${appPath}`);
    process.exit(1);
  }

  if (process.platform === 'darwin') {
    spawn('open', ['-a', appPath], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'win32') {
    spawn(appPath, [], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn(appPath, [], { detached: true, stdio: 'ignore' }).unref();
  }
  console.log(`Launched ${APP_NAME}.`);
}

async function installOrUpdate({ force = false, openAfter = true } = {}) {
  console.log(`Checking GitHub Releases (${REPO}, ${process.platform}/${process.arch})...`);
  const release = await fetchJson(RELEASES_API);
  const latestVersion = String(release.tag_name || '').replace(/^v/i, '');
  const installedVersion = getInstalledVersion();

  if (installedVersion && installedVersion === latestVersion && !force) {
    console.log(`${APP_NAME} v${installedVersion} is already up to date!`);
    if (openAfter) launchApp();
    return;
  }

  const asset = selectAsset(release.assets);
  if (!asset) {
    console.error(`No installer asset found for ${process.platform}/${process.arch} in v${latestVersion}.`);
    console.error(`Download manually at: ${RELEASES_PAGE}`);
    process.exit(1);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-toolbox-cli-'));
  const archivePath = path.join(tmpDir, asset.name);

  try {
    console.log(`${installedVersion ? 'Updating' : 'Installing'} ${APP_NAME} v${latestVersion} (${asset.name})...`);
    await downloadFile(asset.browser_download_url, archivePath);

    if (process.platform === 'darwin') {
      const extractDir = path.join(tmpDir, 'extracted');
      fs.mkdirSync(extractDir, { recursive: true });
      execFileSync('ditto', ['-xk', archivePath, extractDir]);
      const appEntry = fs.readdirSync(extractDir).find((e) => e.endsWith('.app'));
      if (!appEntry) throw new Error('Could not find .app bundle inside downloaded zip');

      const stagedApp = path.join(extractDir, appEntry);
      const { appPath } = getInstalledPaths();

      // Quit running app gracefully if open
      try {
        execFileSync('osascript', ['-e', `tell application "${APP_NAME}" to quit`], { stdio: 'ignore' });
      } catch {
        // Not running
      }

      const backupPath = `${appPath}.backup-${Date.now()}`;
      if (fs.existsSync(appPath)) {
        fs.renameSync(appPath, backupPath);
      }
      try {
        fs.renameSync(stagedApp, appPath);
        try {
          execFileSync('xattr', ['-dr', 'com.apple.quarantine', appPath], { stdio: 'ignore' });
        } catch {
          // Ignore if no quarantine xattr
        }
        if (fs.existsSync(backupPath)) fs.rmSync(backupPath, { recursive: true, force: true });
      } catch (err) {
        if (fs.existsSync(backupPath)) fs.renameSync(backupPath, appPath);
        throw err;
      }
    } else if (process.platform === 'win32') {
      console.log('Running Windows installer...');
      execFileSync(archivePath, ['/S'], { stdio: 'inherit' });
    } else {
      const { appDir, appPath, versionFile } = getInstalledPaths();
      fs.mkdirSync(appDir, { recursive: true });
      fs.copyFileSync(archivePath, appPath);
      fs.chmodSync(appPath, 0o755);
      fs.writeFileSync(versionFile, latestVersion, 'utf8');
    }

    console.log(`✓ ${APP_NAME} v${latestVersion} installed successfully!`);
    if (openAfter) launchApp();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function uninstallApp() {
  const paths = getInstalledPaths();
  if (process.platform === 'darwin') {
    try {
      execFileSync('osascript', ['-e', `tell application "${APP_NAME}" to quit`], { stdio: 'ignore' });
    } catch {
      // Ignore
    }
    if (fs.existsSync(paths.appPath)) {
      fs.rmSync(paths.appPath, { recursive: true, force: true });
      console.log(`Removed ${paths.appPath}`);
    } else {
      console.log(`${APP_NAME} is not installed.`);
    }
  } else if (process.platform === 'win32') {
    const uninstaller = path.join(path.dirname(paths.appPath), `Uninstall ${APP_NAME}.exe`);
    if (fs.existsSync(uninstaller)) {
      execFileSync(uninstaller, ['/S'], { stdio: 'inherit' });
      console.log(`Uninstalled ${APP_NAME}.`);
    } else {
      console.log('Use Windows Settings → Apps to uninstall Dev Toolbox.');
    }
  } else {
    if (fs.existsSync(paths.appDir)) {
      fs.rmSync(paths.appDir, { recursive: true, force: true });
      console.log(`Removed ${paths.appDir}`);
    } else {
      console.log(`${APP_NAME} is not installed.`);
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] || '';

  if (['--help', '-h', 'help'].includes(cmd)) {
    printHelp();
    return;
  }

  if (['--version', '-v', 'version'].includes(cmd)) {
    const appVer = getInstalledVersion();
    console.log(`CLI: v${pkg.version}`);
    console.log(`Desktop App: ${appVer ? `v${appVer}` : 'not installed (run `dev-toolbox` to install)'}`);
    return;
  }

  if (['--uninstall', 'uninstall'].includes(cmd)) {
    uninstallApp();
    return;
  }

  if (['--update', '-u', 'update'].includes(cmd)) {
    await installOrUpdate({ force: args.includes('--force'), openAfter: !args.includes('--no-open') });
    return;
  }

  if (['--install', 'install'].includes(cmd) || !isAppInstalled()) {
    await installOrUpdate({ force: args.includes('--force'), openAfter: !args.includes('--no-open') });
    return;
  }

  launchApp();
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
