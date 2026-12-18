import React, { useState, useEffect } from 'react';
import { THEMES, getSavedThemeId, applyTheme } from '../utils/themes';
import { getAccount, saveAccount, signOutToGuest, getInitials } from '../utils/account';
import GitSyncSection from './GitSyncSection';
import './SettingsModal.css';

export default function SettingsModal({ open, initialTab = 'themes', onClose }) {
  const [activeTab, setActiveTab] = useState(initialTab || 'themes');
  const [selectedTheme, setSelectedTheme] = useState(() => getSavedThemeId());
  const [themeFilter, setThemeFilter] = useState('all'); // 'all' | 'dark' | 'light'

  // Account state (defaults to Guest login)
  const [account, setAccount] = useState(() => getAccount());
  const [displayName, setDisplayName] = useState(() => account.displayName || 'Guest User');
  const [email, setEmail] = useState(() => account.email || '');
  const [githubUsername, setGithubUsername] = useState(() => account.githubUsername || '');
  const [authMethod, setAuthMethod] = useState(() => account.authMethod || 'ssh');
  const [githubToken, setGithubToken] = useState(() => account.githubToken || '');
  const [acctToast, setAcctToast] = useState('');

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab || 'themes');
      setSelectedTheme(getSavedThemeId());
      const cur = getAccount();
      setAccount(cur);
      setDisplayName(cur.displayName || 'Guest User');
      setEmail(cur.email || '');
      setGithubUsername(cur.githubUsername || '');
      setAuthMethod(cur.authMethod || 'ssh');
      setGithubToken(cur.githubToken || '');
      setAcctToast('');
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const filteredThemes = THEMES.filter((t) =>
    themeFilter === 'all' ? true : t.mode === themeFilter
  );

  const handleSelectTheme = (themeId) => {
    setSelectedTheme(themeId);
    applyTheme(themeId, true);
  };

  const handleSaveGuestProfile = () => {
    const updated = saveAccount({
      ...account,
      displayName: displayName.trim() || 'Guest User',
      email: email.trim(),
    });
    setAccount(updated);
    setAcctToast('Profile saved locally.');
    setTimeout(() => setAcctToast(''), 2500);
  };

  const handleConnectGithub = () => {
    if (!githubUsername.trim()) return;
    const updated = saveAccount({
      ...account,
      mode: 'github',
      displayName: displayName.trim() === 'Guest User' ? githubUsername.trim() : displayName.trim() || githubUsername.trim(),
      email: email.trim(),
      githubUsername: githubUsername.trim(),
      authMethod,
      githubToken: authMethod === 'pat' ? githubToken.trim() : '',
      connectedAt: new Date().toISOString(),
    });
    setAccount(updated);
    setDisplayName(updated.displayName);
    setAcctToast(`Connected GitHub account @${updated.githubUsername}.`);
    setTimeout(() => setAcctToast(''), 2800);
  };

  const handleSignOutToGuest = () => {
    const guest = signOutToGuest();
    setAccount(guest);
    setDisplayName(guest.displayName);
    setGithubUsername('');
    setGithubToken('');
    setAcctToast('Switched back to Guest Mode. Your local workspace data is untouched.');
    setTimeout(() => setAcctToast(''), 2800);
  };

  const headerCopy = {
    themes: {
      title: 'Appearance & Themes',
      sub: 'Pick a dark or light palette — applied immediately across your entire Dev Toolbox workspace.',
    },
    account: {
      title: 'Account Management',
      sub: 'Offline-first Guest Mode by default. Optionally link GitHub credentials for private repository Git Sync.',
    },
    git: {
      title: 'Git Sync',
      sub: 'Built-in Git client storing collections, environments, and notes as YAML or JSON files in your repo.',
    },
  }[activeTab];

  return (
    <div
      className="stg-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="stg-dialog" role="dialog" aria-label="Settings">
        {/* Left navigation rail */}
        <aside className="stg-nav">
          <div className="stg-nav-title">Settings</div>
          <button
            type="button"
            className={`stg-nav-item ${activeTab === 'themes' ? 'active' : ''}`}
            onClick={() => setActiveTab('themes')}
          >
            <span>🎨</span>
            <span>Themes</span>
          </button>
          <button
            type="button"
            className={`stg-nav-item ${activeTab === 'account' ? 'active' : ''}`}
            onClick={() => setActiveTab('account')}
          >
            <span>👤</span>
            <span>Account</span>
            <span className="stg-nav-badge">{account.mode === 'github' ? 'GitHub' : 'Guest'}</span>
          </button>
          <button
            type="button"
            className={`stg-nav-item ${activeTab === 'git' ? 'active' : ''}`}
            onClick={() => setActiveTab('git')}
          >
            <span>⎇</span>
            <span>Git Sync</span>
          </button>

          <div className="stg-nav-footer">
            <div className="stg-acct-mini">
              <span className="stg-avatar">{getInitials(account.displayName)}</span>
              <div className="stg-acct-mini-info">
                <div className="stg-acct-mini-name">{account.displayName}</div>
                <div className="stg-acct-mini-role">
                  {account.mode === 'github' ? `@${account.githubUsername}` : 'Guest · Local'}
                </div>
              </div>
            </div>
          </div>
        </aside>

        {/* Right content panel */}
        <section className="stg-main">
          <div className="stg-header">
            <div>
              <h2>{headerCopy.title}</h2>
              <p className="stg-header-sub">{headerCopy.sub}</p>
            </div>
            <button
              type="button"
              className="stg-close-btn"
              onClick={onClose}
              aria-label="Close settings"
            >
              ✕
            </button>
          </div>

          <div className="stg-body">
            {/* ── THEMES GALLERY ── */}
            {activeTab === 'themes' && (
              <div>
                <div className="stg-theme-filters">
                  {['all', 'dark', 'light'].map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={`stg-filter-pill ${themeFilter === f ? 'active' : ''}`}
                      onClick={() => setThemeFilter(f)}
                    >
                      {f.charAt(0).toUpperCase() + f.slice(1)}
                    </button>
                  ))}
                </div>

                <div className="stg-theme-grid" role="radiogroup" aria-label="Workspace themes">
                  {filteredThemes.map((t) => {
                    const isActive = selectedTheme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="radio"
                        aria-checked={isActive}
                        className={`stg-theme-card ${isActive ? 'active' : ''}`}
                        onClick={() => handleSelectTheme(t.id)}
                      >
                        <span className="stg-theme-name">{t.name}</span>
                        <div className="stg-theme-thumb" style={{ background: t.preview.canvas }}>
                          <div className="stg-thumb-sb" style={{ background: t.preview.sidebar }} />
                          <div className="stg-thumb-main">
                            <div className="stg-thumb-top" style={{ background: t.preview.topbar }}>
                              <span
                                className="stg-thumb-accent"
                                style={{ background: t.preview.accent }}
                              />
                            </div>
                            <div className="stg-thumb-body">
                              <div className="stg-thumb-dots">
                                {t.preview.dots.map((hex, i) => (
                                  <span
                                    key={i}
                                    className="stg-thumb-dot"
                                    style={{ background: hex }}
                                  />
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ── ACCOUNT MANAGEMENT (GUEST BY DEFAULT) ── */}
            {activeTab === 'account' && (
              <div>
                {acctToast && <div className="stg-toast">{acctToast}</div>}

                <div className="stg-card">
                  <div className="stg-acct-banner">
                    <div className="stg-acct-banner-left">
                      <span className="stg-avatar stg-avatar--lg">
                        {getInitials(account.displayName)}
                      </span>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 700 }}>{account.displayName}</div>
                        <div className="apt-hint">
                          {account.mode === 'github'
                            ? `Connected to GitHub as @${account.githubUsername} (${account.authMethod === 'pat' ? 'HTTPS Token' : 'SSH Key'})`
                            : 'Default Guest Session — 100% offline local storage, no cloud account required.'}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`stg-status-pill ${
                        account.mode === 'github' ? 'stg-status-pill--ok' : 'stg-status-pill--guest'
                      }`}
                    >
                      {account.mode === 'github' ? '● GitHub Linked' : 'Guest Login'}
                    </span>
                  </div>
                </div>

                {/* Local Profile */}
                <div className="stg-card">
                  <div className="stg-card-title">Local Profile (Used for Git Commits)</div>
                  <div className="stg-form-grid">
                    <div className="stg-field">
                      <label htmlFor="acct-display-name">Display Name</label>
                      <input
                        id="acct-display-name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Guest User"
                      />
                    </div>
                    <div className="stg-field">
                      <label htmlFor="acct-email">Email (optional)</label>
                      <input
                        id="acct-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                      />
                    </div>
                  </div>
                  <div className="stg-row" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleSaveGuestProfile}
                    >
                      Save Profile
                    </button>
                  </div>
                </div>

                {/* Optional GitHub Account Link */}
                <div className="stg-card">
                  <div className="stg-card-title">
                    <span>GitHub Account (Optional — For Personal Repo Sync)</span>
                    {account.mode === 'github' && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={handleSignOutToGuest}
                      >
                        Switch to Guest
                      </button>
                    )}
                  </div>
                  <div className="stg-form-grid">
                    <div className="stg-field">
                      <label htmlFor="acct-gh-user">GitHub Username</label>
                      <input
                        id="acct-gh-user"
                        value={githubUsername}
                        onChange={(e) => setGithubUsername(e.target.value)}
                        placeholder="e.g. psudeep"
                      />
                    </div>
                    <div className="stg-field">
                      <label htmlFor="acct-gh-auth">Git Authentication Method</label>
                      <select
                        id="acct-gh-auth"
                        value={authMethod}
                        onChange={(e) => setAuthMethod(e.target.value)}
                      >
                        <option value="ssh">Local SSH Key / Git Credential Helper (Recommended)</option>
                        <option value="pat">GitHub Personal Access Token (HTTPS)</option>
                      </select>
                    </div>
                  </div>

                  {authMethod === 'pat' && (
                    <div className="stg-field" style={{ marginTop: 10 }}>
                      <label htmlFor="acct-gh-pat">
                        GitHub Personal Access Token (stored locally only — never committed to repos)
                      </label>
                      <input
                        id="acct-gh-pat"
                        type="password"
                        value={githubToken}
                        onChange={(e) => setGithubToken(e.target.value)}
                        placeholder="ghp_... or github_pat_..."
                      />
                    </div>
                  )}

                  <div className="stg-row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
                    <button
                      type="button"
                      className="apt-var-link-btn"
                      onClick={() => setActiveTab('git')}
                    >
                      Configure Git Sync →
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!githubUsername.trim()}
                      onClick={handleConnectGithub}
                    >
                      {account.mode === 'github' ? 'Update GitHub Link' : 'Connect GitHub Account'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── GIT SYNC CLIENT ── */}
            {activeTab === 'git' && (
              <GitSyncSection
                account={account}
                onOpenAccountTab={() => setActiveTab('account')}
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
