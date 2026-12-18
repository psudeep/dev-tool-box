const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods that allow the renderer process to use
// ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  // Platform info
  platform: process.platform,

  // App info
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),

  // File operations
  showSaveDialog: () => ipcRenderer.invoke('show-save-dialog'),

  // Menu navigation
  onNavigateTo: (callback) => {
    ipcRenderer.on('navigate-to', callback);
  },

  // File operations from menu
  onMenuNew: (callback) => {
    ipcRenderer.on('menu-new', callback);
  },

  onMenuOpen: (callback) => {
    ipcRenderer.on('menu-open', callback);
  },

  // HTTP proxy — bypass CORS via main process
  httpRequest: (opts) => ipcRenderer.invoke('http-request', opts),

  // Auto-updater controls
  getUpdateState: () => ipcRenderer.invoke('update-get-state'),
  checkForUpdates: () => ipcRenderer.invoke('update-check'),
  downloadUpdate: () => ipcRenderer.invoke('update-download'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('update-install'),
  openExternalUrl: (url) => ipcRenderer.invoke('open-external-url', url),
  onUpdateStatus: (callback) => {
    ipcRenderer.on('update-status', callback);
  },

  // Origin-independent persistent disk store (survives app updates & dev/prod switches)
  storeGetAllSync: () => ipcRenderer.sendSync('store-get-all-sync'),
  storeSet: (key, value) => ipcRenderer.invoke('store-set', key, value),
  storeRemove: (key) => ipcRenderer.invoke('store-remove', key),
  openDataFolder: () => ipcRenderer.invoke('open-data-folder'),

  // Built-in Git Sync client (YAML / JSON repository sync)
  gitCheck: () => ipcRenderer.invoke('git-check'),
  gitPickDirectory: () => ipcRenderer.invoke('git-pick-directory'),
  gitClone: (opts) => ipcRenderer.invoke('git-clone', opts),
  gitInspect: (repoPath) => ipcRenderer.invoke('git-inspect', repoPath),
  gitExportWorkspace: (opts) => ipcRenderer.invoke('git-export-workspace', opts),
  gitImportWorkspace: (repoPath) => ipcRenderer.invoke('git-import-workspace', repoPath),
  gitCreateBranch: (opts) => ipcRenderer.invoke('git-create-branch', opts),
  gitCheckoutBranch: (opts) => ipcRenderer.invoke('git-checkout-branch', opts),
  gitMergeBranch: (opts) => ipcRenderer.invoke('git-merge-branch', opts),
  gitCommit: (opts) => ipcRenderer.invoke('git-commit', opts),
  gitPull: (opts) => ipcRenderer.invoke('git-pull', opts),
  gitPush: (opts) => ipcRenderer.invoke('git-push', opts),
  gitOpenFolder: (repoPath) => ipcRenderer.invoke('git-open-folder', repoPath),

  // Cleanup listeners
  removeAllListeners: (channel) => {
    ipcRenderer.removeAllListeners(channel);
  },
});
