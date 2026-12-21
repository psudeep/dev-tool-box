import React, { useEffect, useState } from 'react';

const UpdateTicker = () => {
  const [update, setUpdate] = useState({
    status: 'idle',
    currentVersion: '',
    version: null,
    releaseUrl: '',
    percent: 0,
    canAutoInstall: false,
    message: '',
  });
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const api = typeof window !== 'undefined' ? window.electronAPI : null;
    if (!api) return;

    let mounted = true;

    if (api.getUpdateState) {
      api.getUpdateState().then((st) => {
        if (mounted && st) setUpdate(st);
      }).catch(() => {});
    } else if (api.getAppVersion) {
      api.getAppVersion().then((ver) => {
        if (mounted && ver) setUpdate((prev) => ({ ...prev, currentVersion: ver }));
      }).catch(() => {});
    }

    if (api.onUpdateStatus) {
      api.onUpdateStatus((_event, payload) => {
        if (!mounted || !payload) return;
        setUpdate(payload);
        if (['available', 'downloading', 'downloaded', 'checking', 'error'].includes(payload.status)) {
          setDismissed(false);
        }
      });
    }

    return () => {
      mounted = false;
      if (api.removeAllListeners) {
        api.removeAllListeners('update-status');
      }
    };
  }, []);

  // Auto-reset transient "up-to-date" badge back to quiet version chip
  useEffect(() => {
    if (update.status !== 'up-to-date') return;
    const t = setTimeout(() => {
      setUpdate((prev) => (prev.status === 'up-to-date' ? { ...prev, status: 'idle' } : prev));
    }, 4000);
    return () => clearTimeout(t);
  }, [update.status]);

  const api = typeof window !== 'undefined' ? window.electronAPI : null;
  if (!api) {
    return (
      <a
        className="upd-web-cta"
        href="https://github.com/psudeep/dev-tool-box/releases/latest"
        target="_blank"
        rel="noopener noreferrer"
        title="Download the Dev Toolbox Desktop App for macOS, Windows, and Linux (CORS-free API Tester & Git Sync)"
      >
        ⬇ Desktop App
      </a>
    );
  }

  const handleCheck = () => {
    setDismissed(false);
    api.checkForUpdates?.();
  };

  const handleDownload = () => {
    if (update.canAutoInstall) {
      api.downloadUpdate?.();
    } else if (update.releaseUrl) {
      api.openExternalUrl?.(update.releaseUrl);
    }
  };

  const handleRestartToUpdate = () => {
    api.quitAndInstallUpdate?.();
  };

  // Downloaded -> prominent "Restart to Update" ticker
  if (update.status === 'downloaded' && !dismissed) {
    return (
      <div className="upd-ticker upd-ticker--ready" role="status" aria-live="polite">
        <button
          type="button"
          className="upd-ticker-main"
          onClick={handleRestartToUpdate}
          title={`Install v${update.version} and relaunch Dev Toolbox`}
        >
          <span className="upd-pulse-dot" />
          <span>Restart to Update</span>
          {update.version && <span className="upd-ver-tag">v{update.version}</span>}
        </button>
        <button
          type="button"
          className="upd-dismiss"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss update notification"
          title="Later"
        >
          ×
        </button>
      </div>
    );
  }

  // Downloading -> live progress ticker
  if (update.status === 'downloading') {
    return (
      <div className="upd-ticker upd-ticker--downloading" role="status" aria-live="polite">
        <span className="upd-dl-label">
          Updating v{update.version}… {update.percent}%
        </span>
        <span className="upd-progress-track" aria-hidden="true">
          <span className="upd-progress-fill" style={{ width: `${update.percent}%` }} />
        </span>
      </div>
    );
  }

  // Update available -> one-click Download / Open Release ticker
  if (update.status === 'available' && !dismissed) {
    return (
      <div className="upd-ticker upd-ticker--available" role="status" aria-live="polite">
        <span className="upd-avail-dot" />
        <span className="upd-avail-text">Update v{update.version}</span>
        <button
          type="button"
          className="upd-action-btn"
          onClick={handleDownload}
          title={update.canAutoInstall ? 'Download update in background' : 'Open GitHub Release page'}
        >
          {update.canAutoInstall ? 'Update' : 'Download'}
        </button>
        <button
          type="button"
          className="upd-dismiss"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss update notification"
        >
          ×
        </button>
      </div>
    );
  }

  // Checking
  if (update.status === 'checking') {
    return (
      <div className="upd-ticker upd-ticker--muted" role="status">
        <span className="upd-spin" />
        <span>Checking…</span>
      </div>
    );
  }

  // Up-to-date confirmation
  if (update.status === 'up-to-date') {
    return (
      <div className="upd-ticker upd-ticker--ok" role="status">
        <span>✓ Up to date</span>
      </div>
    );
  }

  // Error with retry
  if (update.status === 'error' && !dismissed) {
    return (
      <div className="upd-ticker upd-ticker--err" role="status" title={update.message}>
        <span>Update failed</span>
        <button type="button" className="upd-action-btn" onClick={handleCheck}>
          Retry
        </button>
        <button
          type="button"
          className="upd-dismiss"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss update error"
        >
          ×
        </button>
      </div>
    );
  }

  // Default quiet version pill — click anytime to check for updates
  if (update.currentVersion) {
    return (
      <button
        type="button"
        className="upd-version-pill"
        onClick={handleCheck}
        title={`Dev Toolbox v${update.currentVersion} — Click to check for updates`}
      >
        v{update.currentVersion}
      </button>
    );
  }

  return null;
};

export default UpdateTicker;
