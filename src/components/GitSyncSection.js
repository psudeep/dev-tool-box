import React, { useState, useEffect, useCallback } from 'react';
import { getGitConfig, saveGitConfig } from '../utils/account';
import { refreshStorageCacheFromDisk } from '../utils/storage';

export default function GitSyncSection({ account, onOpenAccountTab }) {
  const [gitCfg, setGitCfg] = useState(() => getGitConfig());
  const [gitInfo, setGitInfo] = useState({ checked: false, available: false, version: '' });
  const [repoStatus, setRepoStatus] = useState(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Setup & actions state
  const [cloneUrl, setCloneUrl] = useState(() => gitCfg.repoUrl || '');
  const [cloneDir, setCloneDir] = useState('');
  const [commitMsg, setCommitMsg] = useState('chore(dev-toolbox): sync workspace resources');
  const [newBranchName, setNewBranchName] = useState('');
  const [mergeSource, setMergeSource] = useState('');
  const [showBranchCreate, setShowBranchCreate] = useState(false);

  const hasGitApi = typeof window !== 'undefined' && Boolean(window.electronAPI?.gitCheck);

  const refreshRepoStatus = useCallback(async (targetPath) => {
    const p = targetPath ?? getGitConfig().repoPath;
    if (!p || !window.electronAPI?.gitInspect) {
      setRepoStatus(null);
      return null;
    }
    const status = await window.electronAPI.gitInspect(p);
    if (status?.ok && status.isGitRepo) {
      setRepoStatus(status);
      return status;
    }
    setRepoStatus(null);
    return null;
  }, []);

  useEffect(() => {
    if (!hasGitApi) {
      setGitInfo({ checked: true, available: false, version: '' });
      return;
    }
    let mounted = true;
    window.electronAPI.gitCheck().then((res) => {
      if (!mounted) return;
      setGitInfo({
        checked: true,
        available: Boolean(res?.available),
        version: res?.version || '',
      });
    });
    if (gitCfg.repoPath) {
      refreshRepoStatus(gitCfg.repoPath);
    }
    return () => {
      mounted = false;
    };
  }, [hasGitApi, gitCfg.repoPath, refreshRepoStatus]);

  const clearFeedback = () => {
    setMessage('');
    setError('');
  };

  const tokenForAuth = account?.authMethod === 'pat' ? account?.githubToken || '' : '';

  const handleUpdateFormat = (format) => {
    const next = saveGitConfig({ format });
    setGitCfg(next);
    setMessage(`Resource storage format set to ${format.toUpperCase()}. Export to Repo to rewrite files in ${format.toUpperCase()}.`);
    setError('');
  };

  const handleToggleIncludeNotes = (checked) => {
    const next = saveGitConfig({ includeNotes: checked });
    setGitCfg(next);
  };

  const handlePickCloneDir = async () => {
    if (!window.electronAPI?.gitPickDirectory) return;
    const picked = await window.electronAPI.gitPickDirectory();
    if (picked) setCloneDir(picked);
  };

  const handleOpenExistingRepo = async () => {
    clearFeedback();
    if (!window.electronAPI?.gitPickDirectory) return;
    const picked = await window.electronAPI.gitPickDirectory();
    if (!picked) return;
    setBusy('inspect');
    try {
      const status = await window.electronAPI.gitInspect(picked);
      if (!status?.ok || !status.isGitRepo) {
        setError(status?.error || 'Selected folder is not a valid Git repository.');
        return;
      }
      const next = saveGitConfig({
        repoPath: picked,
        repoUrl: status.remoteUrl || '',
        format: status.format || gitCfg.format,
      });
      setGitCfg(next);
      setRepoStatus(status);
      setMessage(`Connected local repository on branch "${status.branch}".`);
    } finally {
      setBusy('');
    }
  };

  const handleCloneRepo = async () => {
    clearFeedback();
    if (!cloneUrl.trim()) {
      setError('Enter your GitHub repository URL (HTTPS or SSH).');
      return;
    }
    let dest = cloneDir;
    if (!dest && window.electronAPI?.gitPickDirectory) {
      dest = await window.electronAPI.gitPickDirectory();
      if (!dest) return;
      setCloneDir(dest);
    }
    setBusy('clone');
    try {
      const res = await window.electronAPI.gitClone({
        repoUrl: cloneUrl.trim(),
        targetDir: dest,
        token: tokenForAuth,
      });
      if (!res?.ok) {
        setError(res?.error || 'Failed to clone repository.');
        return;
      }
      const next = saveGitConfig({
        repoPath: res.repoPath,
        repoUrl: cloneUrl.trim(),
        format: res.status?.format || gitCfg.format,
      });
      setGitCfg(next);
      setRepoStatus(res.status);
      setMessage(`Cloned repository into ${res.repoPath}.`);
    } finally {
      setBusy('');
    }
  };

  const handleExportToRepo = async () => {
    clearFeedback();
    if (!gitCfg.repoPath) return;
    setBusy('export');
    try {
      const res = await window.electronAPI.gitExportWorkspace({
        repoPath: gitCfg.repoPath,
        format: gitCfg.format,
        includeNotes: gitCfg.includeNotes,
      });
      if (!res?.ok) {
        setError(res?.error || 'Export failed.');
        return;
      }
      await refreshRepoStatus(gitCfg.repoPath);
      setMessage(
        `Exported ${res.counts.collections} collection(s), ${res.counts.environments} environment(s), and ${res.counts.notes} note(s) as ${gitCfg.format.toUpperCase()} files.`
      );
    } finally {
      setBusy('');
    }
  };

  const handleImportFromRepo = async () => {
    clearFeedback();
    if (!gitCfg.repoPath) return;
    setBusy('import');
    try {
      const res = await window.electronAPI.gitImportWorkspace(gitCfg.repoPath);
      if (!res?.ok) {
        setError(res?.error || 'Import failed.');
        return;
      }
      refreshStorageCacheFromDisk(res.data);
      setMessage(
        `Loaded ${res.counts.collections} collection(s), ${res.counts.environments} environment(s), and ${res.counts.notes} note(s) from repository into workspace.`
      );
    } finally {
      setBusy('');
    }
  };

  const handleCommit = async () => {
    clearFeedback();
    if (!gitCfg.repoPath) return;
    setBusy('commit');
    try {
      const res = await window.electronAPI.gitCommit({
        repoPath: gitCfg.repoPath,
        message: commitMsg,
        authorName: account?.displayName && account.displayName !== 'Guest User' ? account.displayName : '',
        authorEmail: account?.email || '',
      });
      if (!res?.ok) {
        setError(res?.error || 'Commit failed.');
        return;
      }
      setRepoStatus(res.status);
      setMessage('Committed changes to local branch.');
    } finally {
      setBusy('');
    }
  };

  const handlePull = async () => {
    clearFeedback();
    if (!gitCfg.repoPath) return;
    setBusy('pull');
    try {
      const res = await window.electronAPI.gitPull({
        repoPath: gitCfg.repoPath,
        token: tokenForAuth,
      });
      if (!res?.ok) {
        setError(res?.error || 'Pull failed.');
        return;
      }
      setRepoStatus(res.status);
      // Automatically reload workspace resources after pulling
      const imp = await window.electronAPI.gitImportWorkspace(gitCfg.repoPath);
      if (imp?.ok) {
        refreshStorageCacheFromDisk(imp.data);
      }
      saveGitConfig({ lastSyncedAt: new Date().toISOString() });
      setGitCfg(getGitConfig());
      setMessage(`Pulled latest changes from origin/${res.status?.branch || 'main'} and synced workspace.`);
    } finally {
      setBusy('');
    }
  };

  const handlePush = async () => {
    clearFeedback();
    if (!gitCfg.repoPath) return;
    setBusy('push');
    try {
      const res = await window.electronAPI.gitPush({
        repoPath: gitCfg.repoPath,
        token: tokenForAuth,
      });
      if (!res?.ok) {
        setError(res?.error || 'Push failed.');
        return;
      }
      setRepoStatus(res.status);
      saveGitConfig({ lastSyncedAt: new Date().toISOString() });
      setGitCfg(getGitConfig());
      setMessage(`Pushed branch "${res.status?.branch}" to origin.`);
    } finally {
      setBusy('');
    }
  };

  const handleQuickSyncAndPush = async () => {
    clearFeedback();
    if (!gitCfg.repoPath) return;
    setBusy('sync');
    try {
      const exp = await window.electronAPI.gitExportWorkspace({
        repoPath: gitCfg.repoPath,
        format: gitCfg.format,
        includeNotes: gitCfg.includeNotes,
      });
      if (!exp?.ok) {
        setError(exp?.error || 'Export failed.');
        return;
      }
      const commitRes = await window.electronAPI.gitCommit({
        repoPath: gitCfg.repoPath,
        message: commitMsg || 'chore(dev-toolbox): sync workspace resources',
        authorName: account?.displayName && account.displayName !== 'Guest User' ? account.displayName : '',
        authorEmail: account?.email || '',
      });
      // Ignore "Nothing to commit" when pushing existing commits
      if (!commitRes?.ok && !/nothing to commit/i.test(commitRes?.error || '')) {
        setError(commitRes?.error || 'Commit failed.');
        return;
      }
      const pushRes = await window.electronAPI.gitPush({
        repoPath: gitCfg.repoPath,
        token: tokenForAuth,
      });
      if (!pushRes?.ok) {
        setError(pushRes?.error || 'Push failed.');
        await refreshRepoStatus(gitCfg.repoPath);
        return;
      }
      setRepoStatus(pushRes.status);
      saveGitConfig({ lastSyncedAt: new Date().toISOString() });
      setGitCfg(getGitConfig());
      setMessage(`Exported (${gitCfg.format.toUpperCase()}), committed, and pushed to origin/${pushRes.status?.branch}.`);
    } finally {
      setBusy('');
    }
  };

  const handleSwitchBranch = async (branchName) => {
    clearFeedback();
    if (!branchName || !gitCfg.repoPath) return;
    setBusy('branch');
    try {
      const res = await window.electronAPI.gitCheckoutBranch({
        repoPath: gitCfg.repoPath,
        branchName,
      });
      if (!res?.ok) {
        setError(res?.error || 'Branch switch failed.');
        return;
      }
      setRepoStatus(res.status);
      const imp = await window.electronAPI.gitImportWorkspace(gitCfg.repoPath);
      if (imp?.ok) refreshStorageCacheFromDisk(imp.data);
      setMessage(`Switched to branch "${branchName}" and loaded its workspace resources.`);
    } finally {
      setBusy('');
    }
  };

  const handleCreateBranch = async () => {
    clearFeedback();
    if (!newBranchName.trim() || !gitCfg.repoPath) return;
    setBusy('branch');
    try {
      const res = await window.electronAPI.gitCreateBranch({
        repoPath: gitCfg.repoPath,
        branchName: newBranchName.trim(),
      });
      if (!res?.ok) {
        setError(res?.error || 'Branch creation failed.');
        return;
      }
      setRepoStatus(res.status);
      setNewBranchName('');
      setShowBranchCreate(false);
      setMessage(`Created and switched to branch "${res.status?.branch}".`);
    } finally {
      setBusy('');
    }
  };

  const handleMergeBranch = async () => {
    clearFeedback();
    if (!mergeSource || !gitCfg.repoPath) return;
    setBusy('merge');
    try {
      const res = await window.electronAPI.gitMergeBranch({
        repoPath: gitCfg.repoPath,
        sourceBranch: mergeSource,
      });
      if (!res?.ok) {
        setError(res?.error || 'Merge failed.');
        return;
      }
      setRepoStatus(res.status);
      const imp = await window.electronAPI.gitImportWorkspace(gitCfg.repoPath);
      if (imp?.ok) refreshStorageCacheFromDisk(imp.data);
      setMessage(`Merged "${mergeSource}" into "${res.status?.branch}".`);
      setMergeSource('');
    } finally {
      setBusy('');
    }
  };

  const handleDisconnect = () => {
    saveGitConfig({ repoPath: '', repoUrl: '' });
    setGitCfg(getGitConfig());
    setRepoStatus(null);
    setMessage('Disconnected Git repository (local files were not deleted).');
    setError('');
  };

  return (
    <div>
      <div className="stg-callout">
        <strong>How Git Sync works:</strong> Dev Toolbox stores your collections, environments, and notes as human-readable{' '}
        <strong>YAML</strong> or <strong>JSON</strong> files inside your personal or team GitHub repository. Collaborators clone the repo locally and follow standard Git commits, branches, merges, and pull requests — branch protections and access controls are enforced natively by GitHub.
      </div>

      {!hasGitApi && (
        <div className="stg-err">
          Git Sync requires the Dev Toolbox desktop app (Electron). Open Dev Toolbox desktop to clone, commit, pull, and push repositories.
        </div>
      )}

      {hasGitApi && gitInfo.checked && !gitInfo.available && (
        <div className="stg-err">
          Git CLI was not detected on your PATH. Install Git (e.g. <code>xcode-select --install</code> on macOS) and reopen Settings.
        </div>
      )}

      {message && <div className="stg-toast">{message}</div>}
      {error && <div className="stg-err">{error}</div>}

      {/* Storage Format Preference */}
      <div className="stg-card">
        <div className="stg-card-title">
          <span>Repository Resource Format</span>
          {gitInfo.version && <span className="apt-pill">{gitInfo.version}</span>}
        </div>
        <div className="stg-row" style={{ justifyContent: 'space-between' }}>
          <div className="stg-row">
            <button
              type="button"
              className={`stg-filter-pill ${gitCfg.format === 'yaml' ? 'active' : ''}`}
              onClick={() => handleUpdateFormat('yaml')}
            >
              YAML (.yaml) — Recommended
            </button>
            <button
              type="button"
              className={`stg-filter-pill ${gitCfg.format === 'json' ? 'active' : ''}`}
              onClick={() => handleUpdateFormat('json')}
            >
              JSON (.json)
            </button>
          </div>
          <label className="apt-diff-check">
            <input
              type="checkbox"
              checked={gitCfg.includeNotes !== false}
              onChange={(e) => handleToggleIncludeNotes(e.target.checked)}
            />
            Sync Notes folder
          </label>
        </div>
      </div>

      {/* Connect / Clone Repo when no repo is connected */}
      {!repoStatus ? (
        <div className="stg-card">
          <div className="stg-card-title">
            <span>Connect a Personal or Team GitHub Repository</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleOpenExistingRepo} disabled={!hasGitApi || Boolean(busy)}>
              Open Existing Clone…
            </button>
          </div>

          <div className="stg-form-grid">
            <div className="stg-field">
              <label htmlFor="git-clone-url">Repository URL (HTTPS or SSH)</label>
              <input
                id="git-clone-url"
                placeholder="https://github.com/username/my-api-workspace.git"
                value={cloneUrl}
                onChange={(e) => setCloneUrl(e.target.value)}
              />
            </div>
            <div className="stg-field">
              <label htmlFor="git-clone-dir">Local Clone Folder</label>
              <div className="stg-row">
                <input
                  id="git-clone-dir"
                  style={{ flex: 1 }}
                  placeholder="Choose a local folder..."
                  value={cloneDir}
                  onChange={(e) => setCloneDir(e.target.value)}
                />
                <button type="button" className="btn btn-secondary btn-sm" onClick={handlePickCloneDir} disabled={!hasGitApi}>
                  Browse
                </button>
              </div>
            </div>
          </div>

          <div className="stg-row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
            <span className="apt-hint">
              Private HTTPS repo?{' '}
              <button
                type="button"
                className="apt-var-link-btn"
                onClick={onOpenAccountTab}
              >
                {account?.mode === 'github' ? `Using GitHub (${account.githubUsername || account.authMethod.toUpperCase()})` : 'Configure SSH / GitHub PAT in Account'}
              </button>
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!hasGitApi || !gitInfo.available || Boolean(busy)}
              onClick={handleCloneRepo}
            >
              {busy === 'clone' ? 'Cloning…' : 'Clone & Connect'}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Connected Repo Header + Branch Controls */}
          <div className="stg-card">
            <div className="stg-card-title">
              <span>Connected Repository</span>
              <div className="stg-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => window.electronAPI?.gitOpenFolder?.(repoStatus.repoPath)}
                >
                  Open Folder
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => refreshRepoStatus(repoStatus.repoPath)}
                  disabled={Boolean(busy)}
                >
                  Refresh
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={handleDisconnect}
                  disabled={Boolean(busy)}
                >
                  Disconnect
                </button>
              </div>
            </div>

            <div className="apt-hint" style={{ fontFamily: 'var(--font-mono)', wordBreak: 'break-all', marginBottom: 10 }}>
              {repoStatus.repoPath}
              {repoStatus.remoteUrl ? ` · ${repoStatus.remoteUrl}` : ''}
            </div>

            {/* Branch Switch / Create / Merge */}
            <div className="stg-row" style={{ marginBottom: 10 }}>
              <div className="stg-field" style={{ minWidth: 160 }}>
                <label htmlFor="git-branch-select">Active Branch</label>
                <select
                  id="git-branch-select"
                  value={repoStatus.branch}
                  disabled={Boolean(busy)}
                  onChange={(e) => handleSwitchBranch(e.target.value)}
                >
                  {(repoStatus.branches || [repoStatus.branch]).map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>

              <div className="stg-field">
                <label>&nbsp;</label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowBranchCreate((s) => !s)}
                >
                  + New Branch
                </button>
              </div>

              {(repoStatus.branches || []).filter((b) => b !== repoStatus.branch).length > 0 && (
                <div className="stg-field" style={{ marginLeft: 'auto' }}>
                  <label htmlFor="git-merge-select">Merge into {repoStatus.branch}</label>
                  <div className="stg-row">
                    <select
                      id="git-merge-select"
                      value={mergeSource}
                      onChange={(e) => setMergeSource(e.target.value)}
                    >
                      <option value="">Select branch…</option>
                      {(repoStatus.branches || [])
                        .filter((b) => b !== repoStatus.branch)
                        .map((b) => (
                          <option key={b} value={b}>{b}</option>
                        ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!mergeSource || Boolean(busy)}
                      onClick={handleMergeBranch}
                    >
                      Merge
                    </button>
                  </div>
                </div>
              )}
            </div>

            {showBranchCreate && (
              <div className="stg-row" style={{ marginBottom: 10 }}>
                <input
                  className="apt-field"
                  style={{ flex: 1 }}
                  placeholder="feature/payment-apis"
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCreateBranch()}
                />
                <button type="button" className="btn btn-primary btn-sm" onClick={handleCreateBranch} disabled={!newBranchName.trim() || Boolean(busy)}>
                  Create &amp; Checkout
                </button>
              </div>
            )}

            {/* Workspace <-> Repo File Sync */}
            <div className="stg-row" style={{ paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportToRepo} disabled={Boolean(busy)}>
                {busy === 'export' ? 'Exporting…' : `↑ Export Workspace → Repo (${gitCfg.format.toUpperCase()})`}
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleImportFromRepo} disabled={Boolean(busy)}>
                {busy === 'import' ? 'Loading…' : '↓ Load Repo → Workspace'}
              </button>
              <span className="apt-hint" style={{ marginLeft: 'auto' }}>
                Repo files: {repoStatus.resourceCounts?.collections || 0} cols · {repoStatus.resourceCounts?.environments || 0} envs · {repoStatus.resourceCounts?.notes || 0} notes
              </span>
            </div>
          </div>

          {/* Commit, Pull & Push Card */}
          <div className="stg-card">
            <div className="stg-card-title">
              <span>Changes &amp; Sync ({repoStatus.changes?.length || 0} modified)</span>
              <div className="stg-row">
                <button type="button" className="btn btn-secondary btn-sm" onClick={handlePull} disabled={Boolean(busy)}>
                  {busy === 'pull' ? 'Pulling…' : '↓ Pull'}
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handlePush} disabled={Boolean(busy)}>
                  {busy === 'push' ? 'Pushing…' : '↑ Push'}
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleQuickSyncAndPush} disabled={Boolean(busy)}>
                  {busy === 'sync' ? 'Syncing…' : '⚡ Export, Commit & Push'}
                </button>
              </div>
            </div>

            {repoStatus.changes && repoStatus.changes.length > 0 ? (
              <div className="stg-git-changes" style={{ marginBottom: 10 }}>
                {repoStatus.changes.map((c, idx) => {
                  const badge = c.status.includes('D') ? 'D' : c.status.includes('?') || c.status.includes('A') ? 'A' : 'M';
                  return (
                    <div key={`${c.file}-${idx}`} className="stg-git-change-row">
                      <span className={`stg-git-code stg-git-code--${badge}`}>{c.status}</span>
                      <span>{c.file}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="apt-hint" style={{ marginBottom: 10 }}>
                Working tree is clean. Click <strong>Export Workspace → Repo</strong> after editing collections to stage new changes.
              </p>
            )}

            <div className="stg-row">
              <input
                aria-label="Commit message"
                className="apt-field"
                style={{ flex: 1 }}
                placeholder="Commit message..."
                value={commitMsg}
                onChange={(e) => setCommitMsg(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleCommit}
                disabled={!commitMsg.trim() || !repoStatus.changes?.length || Boolean(busy)}
              >
                {busy === 'commit' ? 'Committing…' : 'Commit'}
              </button>
            </div>

            {/* Recent Commits */}
            {repoStatus.commits && repoStatus.commits.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <div className="apt-lt-section-hdr">Recent Commits</div>
                <div className="stg-git-log">
                  {repoStatus.commits.slice(0, 5).map((c) => (
                    <div key={c.hash} className="stg-git-commit">
                      <span className="stg-git-hash">{c.hash}</span>
                      <span className="stg-git-msg" title={c.message}>{c.message}</span>
                      <span className="stg-git-meta">{c.author} · {c.date}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
