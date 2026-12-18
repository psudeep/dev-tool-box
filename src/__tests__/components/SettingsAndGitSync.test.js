import React from 'react';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { render, screen, fireEvent } from '@testing-library/react';
import SettingsModal from '../../components/SettingsModal';
import { resetStorageCacheForTests } from '../../utils/storage';
import { THEMES, applyTheme, getSavedThemeId } from '../../utils/themes';
import { getAccount } from '../../utils/account';

const { stringifyYaml, parseYaml } = require('../../main/yaml');
const { createWorkspaceStore } = require('../../main/store');
const gitSync = require('../../main/gitSync');

describe('Settings Modal — Themes Gallery & Guest Account Management', () => {
  beforeEach(() => {
    localStorage.clear();
    resetStorageCacheForTests();
    jest.clearAllMocks();
    window.electronAPI.storeGetAllSync.mockReturnValue({});
    applyTheme('default', false);
  });

  test('renders Themes gallery and switches light/dark themes live', () => {
    render(<SettingsModal open={true} initialTab="themes" onClose={jest.fn()} />);

    expect(screen.getByText('Appearance & Themes')).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(THEMES.length);

    // Switch to Designer Light
    fireEvent.click(screen.getByRole('radio', { name: /Designer Light/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('designer-light');
    expect(document.documentElement.getAttribute('data-theme-mode')).toBe('light');
    expect(getSavedThemeId()).toBe('designer-light');

    // Filter to Dark themes only
    fireEvent.click(screen.getByRole('button', { name: /^Dark$/i }));
    const darkCount = THEMES.filter((t) => t.mode === 'dark').length;
    expect(screen.getAllByRole('radio')).toHaveLength(darkCount);
  });

  test('defaults to Guest login and supports linking GitHub account and switching back to Guest', () => {
    render(<SettingsModal open={true} initialTab="account" onClose={jest.fn()} />);

    expect(screen.getByText('Guest Login')).toBeInTheDocument();
    expect(getAccount().mode).toBe('guest');

    // Update local profile
    fireEvent.change(screen.getByLabelText(/Display Name/i), { target: { value: 'Prashant QA' } });
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'qa@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Profile/i }));
    expect(getAccount().displayName).toBe('Prashant QA');
    expect(getAccount().email).toBe('qa@example.com');

    // Link GitHub account
    fireEvent.change(screen.getByLabelText(/GitHub Username/i), { target: { value: 'psudeep' } });
    fireEvent.click(screen.getByRole('button', { name: /Connect GitHub Account/i }));
    expect(screen.getByText(/GitHub Linked/i)).toBeInTheDocument();
    expect(getAccount().mode).toBe('github');
    expect(getAccount().githubUsername).toBe('psudeep');

    // Switch back to Guest
    fireEvent.click(screen.getByRole('button', { name: /Switch to Guest/i }));
    expect(screen.getByText('Guest Login')).toBeInTheDocument();
    expect(getAccount().mode).toBe('guest');
  });
});

describe('Zero-dependency YAML serializer & Git Sync client engine', () => {
  let tmpRoot;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-toolbox-gitsync-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  test('round-trips complex API collection with multiline JSON body, URLs, and headers through YAML', () => {
    const sampleCollection = {
      id: 'col_pay_1',
      name: 'Payment Platform APIs',
      requests: [
        {
          id: 'req_1',
          name: 'Create Order',
          method: 'POST',
          url: 'https://api.example.com:8443/v1/orders?currency=INR',
          enabled: true,
          retries: 3,
          emptyList: [],
          emptyObj: {},
          bodyRaw: '{\n  "orderId": "ORD-101",\n  "amount": 250.5,\n  "paid": false\n}',
          headers: [
            { key: 'Content-Type', value: 'application/json', enabled: true },
            { key: 'X-Api-Key', value: '{{API_KEY}}', enabled: true },
          ],
        },
      ],
    };

    const yamlText = stringifyYaml(sampleCollection);
    expect(yamlText).toContain('name: Payment Platform APIs');
    expect(yamlText).toContain('bodyRaw: |-');

    const parsed = parseYaml(yamlText);
    expect(parsed).toEqual(sampleCollection);
  });

  test('exports YAML & JSON files, commits, branches, merges, and imports back into workspaceStore', async () => {
    const repoDir = path.join(tmpRoot, 'repo');
    const userDataDir = path.join(tmpRoot, 'userdata');
    fs.mkdirSync(repoDir, { recursive: true });

    // Initialize a real local git repository
    execFileSync('git', ['init', '-b', 'main'], { cwd: repoDir });
    execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: repoDir });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repoDir });

    const workspaceData = {
      'api-collections': [
        {
          id: 'col_1',
          name: 'Checkout APIs',
          requests: [{ id: 'r1', name: 'Health', method: 'GET', url: 'https://api.example.com/health' }],
        },
      ],
      'api-environments': [
        { id: 'none', name: 'No Environment', vars: [] },
        { id: 'env_1', name: 'Staging', vars: [{ key: 'base_url', value: 'https://staging.example.com' }] },
      ],
      'dev-toolbox-notes': [
        { id: 'note_1', title: 'Release Checklist', content: '<p>Verify p95 &lt; 500ms</p>', pinned: true },
      ],
    };

    // 1. Export as YAML
    const expYaml = gitSync.exportWorkspaceToRepo({
      repoPath: repoDir,
      format: 'yaml',
      includeNotes: true,
      workspaceData,
    });
    expect(expYaml.ok).toBe(true);
    expect(fs.existsSync(path.join(repoDir, '.devtoolbox', 'project.yaml'))).toBe(true);
    expect(fs.existsSync(path.join(repoDir, 'collections', 'checkout-apis--col_1.yaml'))).toBe(true);

    // 2. Inspect status & commit on main
    const statusBeforeCommit = await gitSync.inspectRepo(repoDir);
    expect(statusBeforeCommit.ok).toBe(true);
    expect(statusBeforeCommit.branch).toBe('main');
    expect(statusBeforeCommit.changes.length).toBeGreaterThanOrEqual(4);

    const commitRes = await gitSync.commitChanges({
      repoPath: repoDir,
      message: 'feat: initial yaml sync',
      authorName: 'QA Lead',
      authorEmail: 'qa@example.com',
    });
    expect(commitRes.ok).toBe(true);
    expect(commitRes.status.changes).toHaveLength(0);
    expect(commitRes.status.commits[0].message).toBe('feat: initial yaml sync');

    // 3. Create branch, switch format to JSON (replaces stale .yaml files cleanly), commit & merge into main
    const branchRes = await gitSync.createBranch({ repoPath: repoDir, branchName: 'feature/json-format' });
    expect(branchRes.ok).toBe(true);
    expect(branchRes.status.branch).toBe('feature/json-format');

    const expJson = gitSync.exportWorkspaceToRepo({
      repoPath: repoDir,
      format: 'json',
      includeNotes: true,
      workspaceData,
    });
    expect(expJson.ok).toBe(true);
    expect(fs.existsSync(path.join(repoDir, 'collections', 'checkout-apis--col_1.json'))).toBe(true);
    expect(fs.existsSync(path.join(repoDir, 'collections', 'checkout-apis--col_1.yaml'))).toBe(false);

    const commitJson = await gitSync.commitChanges({
      repoPath: repoDir,
      message: 'chore: switch resource format to json',
    });
    expect(commitJson.ok).toBe(true);

    const backToMain = await gitSync.checkoutBranch({ repoPath: repoDir, branchName: 'main' });
    expect(backToMain.ok).toBe(true);

    const mergeRes = await gitSync.mergeBranch({ repoPath: repoDir, sourceBranch: 'feature/json-format' });
    expect(mergeRes.ok).toBe(true);
    expect(mergeRes.status.format).toBe('json');

    // 4. Import repository resources into a brand-new workspaceStore
    const store = createWorkspaceStore(userDataDir);
    const imp = gitSync.importRepoToWorkspace({ repoPath: repoDir, workspaceStore: store });
    expect(imp.ok).toBe(true);
    expect(imp.counts).toEqual({ collections: 1, environments: 1, notes: 1 });
    expect(store.get('api-collections')[0].name).toBe('Checkout APIs');
    expect(store.get('api-environments')).toHaveLength(2); // No Environment + Staging
    expect(store.get('dev-toolbox-notes')[0].title).toBe('Release Checklist');
  });
});
