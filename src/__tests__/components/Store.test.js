import fs from 'fs';
import os from 'os';
import path from 'path';
import { storeGet, storeSet, resetStorageCacheForTests } from '../../utils/storage';

const { createWorkspaceStore } = require('../../main/store');

describe('workspace disk store & localStorage migration', () => {
  let tmpDir;

  beforeEach(() => {
    localStorage.clear();
    resetStorageCacheForTests();
    jest.clearAllMocks();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-toolbox-store-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('persists collections atomically across store reloads (simulating app update)', () => {
    const store1 = createWorkspaceStore(tmpDir);
    const cols = [{ id: 'c1', name: 'Payment Platform APIs', requests: [{ id: 'r1', name: 'T-1' }] }];
    expect(store1.set('api-collections', cols)).toBe(true);

    // Re-open store from disk as a newly updated binary would
    const store2 = createWorkspaceStore(tmpDir);
    expect(store2.get('api-collections')).toEqual(cols);
    expect(fs.existsSync(path.join(tmpDir, 'data', 'workspace.json'))).toBe(true);
  });

  test('auto-migrates legacy localStorage collections into disk store when disk is empty', () => {
    const legacyCols = [{ id: 'c2', name: 'THB APIs', requests: [] }];
    localStorage.setItem('api-collections', JSON.stringify(legacyCols));
    window.electronAPI.storeGetAllSync.mockReturnValue({ 'api-collections': [] });

    const loaded = storeGet('api-collections', []);
    expect(loaded).toEqual(legacyCols);
    expect(window.electronAPI.storeSet).toHaveBeenCalledWith('api-collections', legacyCols);

    // Subsequent writes dual-write to disk and localStorage
    const nextCols = [...legacyCols, { id: 'c3', name: 'Auth APIs', requests: [] }];
    storeSet('api-collections', nextCols);
    expect(window.electronAPI.storeSet).toHaveBeenCalledWith('api-collections', nextCols);
  });

  test('auto-migrates legacy localStorage environments and response cache when disk only holds defaults', () => {
    const defaultEnvs = [{ id: 'none', name: 'No Environment', vars: [] }];
    const legacyEnvs = [...defaultEnvs, { id: 'env-1', name: 'Staging', vars: [{ key: 'base_url', value: 'https://staging.example.com' }] }];
    const legacyCache = { 'req:r1': { status: 200, bodyStr: '{"ok":true}' } };

    localStorage.setItem('api-environments', JSON.stringify(legacyEnvs));
    localStorage.setItem('api-response-cache', JSON.stringify(legacyCache));
    window.electronAPI.storeGetAllSync.mockReturnValue({
      'api-environments': defaultEnvs,
      'api-response-cache': {},
    });

    const loadedEnvs = storeGet('api-environments', defaultEnvs, {
      isDefault: (v) =>
        Array.isArray(v) &&
        v.length === 1 &&
        v[0]?.id === 'none' &&
        (!v[0].vars || v[0].vars.length === 0),
    });
    expect(loadedEnvs).toEqual(legacyEnvs);
    expect(window.electronAPI.storeSet).toHaveBeenCalledWith('api-environments', legacyEnvs);

    const loadedCache = storeGet('api-response-cache', {});
    expect(loadedCache).toEqual(legacyCache);
    expect(window.electronAPI.storeSet).toHaveBeenCalledWith('api-response-cache', legacyCache);
  });
});
