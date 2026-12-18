const fs = require('fs');
const path = require('path');

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Atomic, origin-independent JSON disk store inside app.getPath('userData')/data/workspace.json.
 * Survives app updates, Electron/Chromium upgrades, and dev (http://) vs packaged (file://) switches.
 */
function createWorkspaceStore(userDataDir) {
  const dataDir = path.join(userDataDir, 'data');
  const filePath = path.join(dataDir, 'workspace.json');

  let cache = {};

  const ensureDir = () => {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
  };

  const loadFromDisk = () => {
    try {
      ensureDir();
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          cache = parsed;
          return;
        }
      }
    } catch {
      // Preserve empty cache if file is unreadable; do not overwrite corrupt file silently
    }
  };

  const persistToDisk = () => {
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      ensureDir();
      fs.writeFileSync(tmpPath, JSON.stringify(cache, null, 2), 'utf-8');
      fs.renameSync(tmpPath, filePath);
      return true;
    } catch {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // Ignore temp cleanup failure
      }
      return false;
    }
  };

  loadFromDisk();

  return {
    getDataDir: () => {
      ensureDir();
      return dataDir;
    },
    getFilePath: () => filePath,
    getAll: () => ({ ...cache }),
    get: (key) => (Object.prototype.hasOwnProperty.call(cache, key) ? cache[key] : undefined),
    set: (key, value) => {
      if (typeof key !== 'string' || !key || FORBIDDEN_KEYS.has(key)) return false;
      cache[key] = value;
      return persistToDisk();
    },
    remove: (key) => {
      if (typeof key !== 'string' || !key || FORBIDDEN_KEYS.has(key)) return false;
      delete cache[key];
      return persistToDisk();
    },
    flush: () => persistToDisk(),
  };
}

module.exports = { createWorkspaceStore };
