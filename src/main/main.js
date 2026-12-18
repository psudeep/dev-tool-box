const { app, BrowserWindow, Menu, ipcMain, dialog, nativeImage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { createUpdater } = require('./updater');
const { createWorkspaceStore } = require('./store');
const gitSync = require('./gitSync');

const isDev = !app.isPackaged;

let mainWindow;
let updater;
let workspaceStore;

function resolveAppIcon() {
  const candidates = isDev
    ? [
        path.join(__dirname, '../../public/icon.png'),
        path.join(app.getAppPath(), 'public', 'icon.png'),
        path.join(__dirname, '../../build/icon.png'),
      ]
    : [
        path.join(__dirname, '../../build/icon.png'),
        path.join(process.resourcesPath, 'icon.png'),
        path.join(__dirname, '../../public/icon.png'),
      ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const img = nativeImage.createFromPath(candidate);
      if (!img.isEmpty()) {
        return { image: img, iconPath: candidate };
      }
    }
  }
  return { image: null, iconPath: null };
}

function sendToRenderer(channel, ...args) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, ...args);
  }
}

function createWindow() {
  const { image: appIcon } = resolveAppIcon();
  const isMac = process.platform === 'darwin';

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: '#0f1117',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      enableRemoteModule: false,
      preload: path.join(__dirname, 'preload.js'),
    },
    ...(appIcon ? { icon: appIcon } : {}),
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    ...(isMac ? { trafficLightPosition: { x: 14, y: 15 } } : {}),
    show: false,
  });

  const startUrl = isDev
    ? 'http://localhost:3004'
    : `file://${path.join(__dirname, '../../build/index.html')}`;

  mainWindow.loadURL(startUrl);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  if (isDev && process.env.OPEN_DEVTOOLS === '1') {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createMenu() {
  const isMac = process.platform === 'darwin';

  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              {
                label: 'Check for Updates…',
                click: () => updater?.checkForUpdates({ silent: false, autoDownload: true }),
              },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'New',
          accelerator: 'CmdOrCtrl+N',
          click: () => sendToRenderer('menu-new'),
        },
        {
          label: 'Open File...',
          accelerator: 'CmdOrCtrl+O',
          click: async () => {
            if (!mainWindow) return;
            const result = await dialog.showOpenDialog(mainWindow, {
              properties: ['openFile'],
              filters: [
                { name: 'All Files', extensions: ['*'] },
                { name: 'JSON', extensions: ['json'] },
                { name: 'Text', extensions: ['txt'] },
                { name: 'Markdown', extensions: ['md'] },
              ],
            });

            if (!result.canceled && result.filePaths[0]) {
              sendToRenderer('menu-open', result.filePaths[0]);
            }
          },
        },
        {
          label: 'Open Data Folder',
          click: () => {
            if (workspaceStore) {
              shell.openPath(workspaceStore.getDataDir());
            }
          },
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Tools',
      submenu: [
        {
          label: 'Home',
          accelerator: 'CmdOrCtrl+0',
          click: () => sendToRenderer('navigate-to', '/'),
        },
        { type: 'separator' },
        {
          label: 'JSON Formatter',
          accelerator: 'CmdOrCtrl+1',
          click: () => sendToRenderer('navigate-to', '/json-formatter'),
        },
        {
          label: 'Base64 / JWT Decoder',
          accelerator: 'CmdOrCtrl+2',
          click: () => sendToRenderer('navigate-to', '/decoder'),
        },
        {
          label: 'cURL Converter',
          accelerator: 'CmdOrCtrl+3',
          click: () => sendToRenderer('navigate-to', '/curl-converter'),
        },
        {
          label: 'Regex Tester',
          accelerator: 'CmdOrCtrl+4',
          click: () => sendToRenderer('navigate-to', '/regex-tester'),
        },
        {
          label: 'Color Picker',
          accelerator: 'CmdOrCtrl+5',
          click: () => sendToRenderer('navigate-to', '/color-picker'),
        },
        {
          label: 'Markdown Preview',
          accelerator: 'CmdOrCtrl+6',
          click: () => sendToRenderer('navigate-to', '/markdown-preview'),
        },
        {
          label: 'API Tester',
          accelerator: 'CmdOrCtrl+7',
          click: () => sendToRenderer('navigate-to', '/api-tester'),
        },
        {
          label: 'Notes',
          accelerator: 'CmdOrCtrl+8',
          click: () => sendToRenderer('navigate-to', '/notes'),
        },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Check for Updates…',
          click: () => updater?.checkForUpdates({ silent: false, autoDownload: true }),
        },
        ...(isDev
          ? [
              {
                label: 'Preview Update Ticker (Dev)',
                click: () => updater?.simulateUpdate(),
              },
            ]
          : []),
        { type: 'separator' },
        {
          label: 'About Dev Toolbox',
          click: () => {
            if (!mainWindow) return;
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'About Dev Toolbox',
              message: `Dev Toolbox v${app.getVersion()}`,
              detail: 'Offline-first developer utilities desktop application',
            });
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

app.setName('Dev Toolbox');

app.whenReady().then(() => {
  workspaceStore = createWorkspaceStore(app.getPath('userData'));
  const { image: appIcon, iconPath } = resolveAppIcon();

  if (process.platform === 'darwin') {
    if (app.dock && appIcon) {
      app.dock.setIcon(appIcon);
    }
    if (app.setAboutPanelOptions) {
      app.setAboutPanelOptions({
        applicationName: 'Dev Toolbox',
        applicationVersion: app.getVersion(),
        ...(iconPath ? { iconPath } : {}),
      });
    }
  }

  updater = createUpdater({
    app,
    isDev,
    sendStatus: (payload) => sendToRenderer('update-status', payload),
  });

  createWindow();
  createMenu();
  updater.startAutoCheck();
});

app.on('before-quit', () => {
  updater?.stopAutoCheck();
  workspaceStore?.flush();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// IPC handlers
ipcMain.handle('get-app-version', () => app.getVersion());

ipcMain.handle('update-get-state', () => (updater ? updater.getState() : { status: 'idle', currentVersion: app.getVersion() }));
ipcMain.handle('update-check', () => (updater ? updater.checkForUpdates({ silent: false, autoDownload: true }) : null));
ipcMain.handle('update-download', () => (updater ? updater.downloadUpdate() : null));
ipcMain.handle('update-install', () => (updater ? updater.quitAndInstall() : { ok: false }));
ipcMain.handle('open-external-url', (_event, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    return shell.openExternal(url);
  }
  return false;
});

// Persistent disk store IPC handlers
ipcMain.on('store-get-all-sync', (event) => {
  event.returnValue = workspaceStore ? workspaceStore.getAll() : {};
});
ipcMain.handle('store-set', (_event, key, value) => {
  return workspaceStore ? workspaceStore.set(key, value) : false;
});
ipcMain.handle('store-remove', (_event, key) => {
  return workspaceStore ? workspaceStore.remove(key) : false;
});
ipcMain.handle('open-data-folder', () => {
  return workspaceStore ? shell.openPath(workspaceStore.getDataDir()) : '';
});

// Git Sync IPC handlers
ipcMain.handle('git-check', () => gitSync.checkGitAvailable());
ipcMain.handle('git-pick-directory', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory'],
    title: 'Select Local Git Repository Folder',
  });
  return res.canceled ? null : res.filePaths[0] || null;
});
ipcMain.handle('git-clone', (_event, opts) => gitSync.cloneRepo(opts || {}));
ipcMain.handle('git-inspect', (_event, repoPath) => gitSync.inspectRepo(repoPath));
ipcMain.handle('git-export-workspace', (_event, opts) => {
  const workspaceData = workspaceStore ? workspaceStore.getAll() : {};
  return gitSync.exportWorkspaceToRepo({
    repoPath: opts?.repoPath,
    format: opts?.format || 'yaml',
    includeNotes: opts?.includeNotes !== false,
    workspaceData,
  });
});
ipcMain.handle('git-import-workspace', (_event, repoPath) => {
  return gitSync.importRepoToWorkspace({ repoPath, workspaceStore });
});
ipcMain.handle('git-create-branch', (_event, opts) => gitSync.createBranch(opts || {}));
ipcMain.handle('git-checkout-branch', (_event, opts) => gitSync.checkoutBranch(opts || {}));
ipcMain.handle('git-merge-branch', (_event, opts) => gitSync.mergeBranch(opts || {}));
ipcMain.handle('git-commit', (_event, opts) => gitSync.commitChanges(opts || {}));
ipcMain.handle('git-pull', (_event, opts) => gitSync.pullRepo(opts || {}));
ipcMain.handle('git-push', (_event, opts) => gitSync.pushRepo(opts || {}));
ipcMain.handle('git-open-folder', (_event, repoPath) => {
  if (typeof repoPath === 'string' && repoPath && fs.existsSync(repoPath)) {
    return shell.openPath(repoPath);
  }
  return '';
});

function decompressBody(buffer, encoding) {
  const enc = (encoding || '').toLowerCase();
  try {
    if (enc.includes('gzip')) return zlib.gunzipSync(buffer).toString('utf-8');
    if (enc.includes('br')) return zlib.brotliDecompressSync(buffer).toString('utf-8');
    if (enc.includes('deflate')) return zlib.inflateSync(buffer).toString('utf-8');
  } catch {
    // Fall back to raw utf-8 if server mislabels encoding
  }
  return buffer.toString('utf-8');
}

function executeHttpRequest(opts, redirectsLeft = 5) {
  let rawUrl = (opts.url || '').trim();
  if (!/^https?:\/\//i.test(rawUrl)) {
    rawUrl = `https://${rawUrl}`;
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (err) {
    return Promise.resolve({
      status: 0,
      statusText: 'Invalid URL',
      data: '',
      headers: {},
      error: true,
      message: `Invalid URL: ${err.message}`,
    });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return Promise.resolve({
      status: 0,
      statusText: 'Unsupported Protocol',
      data: '',
      headers: {},
      error: true,
      message: `Only http:// and https:// URLs are supported (received ${parsed.protocol})`,
    });
  }

  const client = parsed.protocol === 'https:' ? require('https') : require('http');

  return new Promise((resolve) => {
    const reqOpts = {
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: opts.method || 'GET',
      headers: opts.headers || {},
      timeout: opts.timeout || 30000,
    };

    const req = client.request(reqOpts, (res) => {
      const statusCode = res.statusCode || 0;
      const location = res.headers.location;

      // Follow standard HTTP redirects
      if ([301, 302, 303, 307, 308].includes(statusCode) && location && redirectsLeft > 0) {
        res.resume();
        const nextUrl = new URL(location, parsed).toString();
        const nextMethod = statusCode === 303 ? 'GET' : reqOpts.method;
        const nextBody = statusCode === 303 ? '' : opts.body;
        resolve(
          executeHttpRequest(
            { ...opts, url: nextUrl, method: nextMethod, body: nextBody },
            redirectsLeft - 1
          )
        );
        return;
      }

      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        const body = decompressBody(buffer, res.headers['content-encoding']);
        const headers = {};
        for (const [k, v] of Object.entries(res.headers)) {
          headers[k] = Array.isArray(v) ? v.join(', ') : v;
        }
        resolve({
          status: statusCode,
          statusText: res.statusMessage || '',
          headers,
          data: body,
          error: false,
        });
      });
    });

    req.on('error', (err) => {
      resolve({
        status: 0,
        statusText: 'Network Error',
        data: '',
        headers: {},
        error: true,
        message: err.message,
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({
        status: 0,
        statusText: 'Timeout',
        data: '',
        headers: {},
        error: true,
        message: 'Request timed out',
      });
    });

    if (opts.body) {
      req.write(typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body));
    }
    req.end();
  });
}

// HTTP proxy — bypasses CORS by making requests from the main process
ipcMain.handle('http-request', async (_event, opts) => executeHttpRequest(opts));

ipcMain.handle('show-save-dialog', async () => {
  if (!mainWindow) return { canceled: true };
  return dialog.showSaveDialog(mainWindow, {
    filters: [
      { name: 'JSON', extensions: ['json'] },
      { name: 'Text', extensions: ['txt'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
});
