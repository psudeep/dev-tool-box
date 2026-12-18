/**
 * Persistent storage helper backed by Electron's origin-independent disk store
 * (~/Library/Application Support/Dev Toolbox/data/workspace.json on macOS),
 * with automatic one-time migration from legacy localStorage and browser fallback.
 */

let memoryMirror = null;

function ensureHydrated() {
  if (memoryMirror !== null) return memoryMirror;
  try {
    if (typeof window !== 'undefined' && window.electronAPI?.storeGetAllSync) {
      const data = window.electronAPI.storeGetAllSync();
      memoryMirror = data && typeof data === 'object' ? { ...data } : {};
      return memoryMirror;
    }
  } catch {
    // Fall back to localStorage-only mode
  }
  memoryMirror = {};
  return memoryMirror;
}

export function resetStorageCacheForTests() {
  memoryMirror = null;
}

export function refreshStorageCacheFromDisk(importedData = null) {
  memoryMirror = null;
  const fresh = ensureHydrated();
  if (importedData && typeof importedData === 'object') {
    Object.entries(importedData).forEach(([k, v]) => {
      fresh[k] = v;
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch {
        // Ignore quota errors
      }
    });
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('dev-toolbox-workspace-reloaded', { detail: fresh }));
  }
  return fresh;
}

function isEmptyPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0;
}

function isNonEmptyPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0;
}

export function storeGet(key, fallback, options = {}) {
  const mirror = ensureHydrated();
  const hasDisk = Object.prototype.hasOwnProperty.call(mirror, key);
  const diskVal = hasDisk ? mirror[key] : undefined;

  // Read localStorage for browser mode or one-time migration from pre-v1.0.3 versions
  let lsVal;
  let hasLs = false;
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      lsVal = JSON.parse(raw);
      hasLs = true;
    }
  } catch {
    // Ignore malformed JSON in localStorage
  }

  const { isDefault } = options;
  const shouldMigrateFromLs =
    hasLs &&
    lsVal !== undefined &&
    ((Array.isArray(diskVal) && diskVal.length === 0 && Array.isArray(lsVal) && lsVal.length > 0) ||
      (isEmptyPlainObject(diskVal) && isNonEmptyPlainObject(lsVal)) ||
      (typeof isDefault === 'function' && isDefault(diskVal) && !isDefault(lsVal)));

  if (hasDisk && diskVal !== undefined && !shouldMigrateFromLs) {
    return diskVal;
  }

  if (hasLs && lsVal !== undefined) {
    // Auto-migrate legacy localStorage data into workspace.json
    storeSet(key, lsVal);
    return lsVal;
  }

  return fallback;
}

export function storeSet(key, value) {
  const mirror = ensureHydrated();
  mirror[key] = value;

  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore localStorage quota errors
  }

  try {
    if (typeof window !== 'undefined' && window.electronAPI?.storeSet) {
      window.electronAPI.storeSet(key, value);
    }
  } catch {
    // Ignore IPC errors in browser/test mode
  }
}

export function storeGetString(key, fallback = '') {
  const mirror = ensureHydrated();
  if (Object.prototype.hasOwnProperty.call(mirror, key) && typeof mirror[key] === 'string') {
    return mirror[key];
  }

  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      storeSetString(key, raw);
      return raw;
    }
  } catch {
    // Ignore
  }

  return fallback;
}

export function storeSetString(key, value) {
  const str = String(value);
  const mirror = ensureHydrated();
  mirror[key] = str;

  try {
    localStorage.setItem(key, str);
  } catch {
    // Ignore
  }

  try {
    if (typeof window !== 'undefined' && window.electronAPI?.storeSet) {
      window.electronAPI.storeSet(key, str);
    }
  } catch {
    // Ignore
  }
}
