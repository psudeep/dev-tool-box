import { storeGet, storeSet } from './storage';

export const ACCOUNT_STORAGE_KEY = 'dev-toolbox-account';
export const GIT_CONFIG_STORAGE_KEY = 'dev-toolbox-git-config';

export const DEFAULT_ACCOUNT = {
  mode: 'guest', // 'guest' | 'github'
  displayName: 'Guest User',
  email: '',
  githubUsername: '',
  authMethod: 'ssh', // 'ssh' | 'pat'
  githubToken: '', // stored locally in userData/workspace.json, never written into git repos
  connectedAt: null,
};

export const DEFAULT_GIT_CONFIG = {
  repoPath: '',
  repoUrl: '',
  format: 'yaml', // 'yaml' | 'json'
  includeNotes: true,
  lastSyncedAt: null,
};

export function getAccount() {
  const saved = storeGet(ACCOUNT_STORAGE_KEY, null);
  if (!saved || typeof saved !== 'object') return { ...DEFAULT_ACCOUNT };
  return { ...DEFAULT_ACCOUNT, ...saved };
}

export function saveAccount(nextAccount) {
  const merged = { ...DEFAULT_ACCOUNT, ...nextAccount };
  storeSet(ACCOUNT_STORAGE_KEY, merged);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('dev-toolbox-account-changed', { detail: merged }));
  }
  return merged;
}

export function signOutToGuest() {
  const current = getAccount();
  return saveAccount({
    ...DEFAULT_ACCOUNT,
    displayName: current.mode === 'github' ? 'Guest User' : current.displayName || 'Guest User',
    email: current.email || '',
  });
}

export function getInitials(name = 'Guest User') {
  const parts = String(name || 'GU').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getGitConfig() {
  const saved = storeGet(GIT_CONFIG_STORAGE_KEY, null);
  if (!saved || typeof saved !== 'object') return { ...DEFAULT_GIT_CONFIG };
  return { ...DEFAULT_GIT_CONFIG, ...saved };
}

export function saveGitConfig(patch) {
  const merged = { ...getGitConfig(), ...patch };
  storeSet(GIT_CONFIG_STORAGE_KEY, merged);
  return merged;
}
