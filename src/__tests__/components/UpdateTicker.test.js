import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import UpdateTicker from '../../components/UpdateTicker';

jest.mock('electron', () => ({
  shell: { openExternal: jest.fn() },
}), { virtual: true });

const {
  compareVersions,
  selectAssetForPlatform,
  resolveRunningMacAppPath,
} = require('../../main/updater');

describe('updater helpers', () => {
  test('compareVersions compares semver strings accurately', () => {
    expect(compareVersions('v1.0.1', '1.0.0')).toBe(1);
    expect(compareVersions('1.2.0', '1.10.0')).toBe(-1);
    expect(compareVersions('1.0.10', '1.0.2')).toBe(1);
    expect(compareVersions('v1.0.0', '1.0.0')).toBe(0);
  });

  test('selectAssetForPlatform picks architecture-matched macOS zip first', () => {
    const assets = [
      { name: 'Dev-Toolbox-1.1.0-arm64.dmg', browser_download_url: 'https://example.com/arm.dmg' },
      { name: 'Dev-Toolbox-1.1.0-arm64.zip', browser_download_url: 'https://example.com/arm.zip' },
      { name: 'Dev-Toolbox-1.1.0-x64.zip', browser_download_url: 'https://example.com/x64.zip' },
    ];

    expect(selectAssetForPlatform(assets, 'darwin', 'arm64').name).toBe('Dev-Toolbox-1.1.0-arm64.zip');
    expect(selectAssetForPlatform(assets, 'darwin', 'x64').name).toBe('Dev-Toolbox-1.1.0-x64.zip');

    const winAssets = [
      { name: 'Dev-Toolbox-1.1.0-Setup-x64.exe', browser_download_url: 'https://example.com/setup.exe' },
      { name: 'Dev-Toolbox-1.1.0-x64.AppImage', browser_download_url: 'https://example.com/app.AppImage' },
    ];
    expect(selectAssetForPlatform(winAssets, 'win32', 'x64').name).toBe('Dev-Toolbox-1.1.0-Setup-x64.exe');
    expect(selectAssetForPlatform(winAssets, 'linux', 'x64').name).toBe('Dev-Toolbox-1.1.0-x64.AppImage');
  });

  test('resolveRunningMacAppPath resolves packaged .app bundle and skips dev binary', () => {
    expect(
      resolveRunningMacAppPath('/Applications/Dev Toolbox.app/Contents/MacOS/Dev Toolbox')
    ).toBe('/Applications/Dev Toolbox.app');
    expect(
      resolveRunningMacAppPath('/repo/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron')
    ).toBeNull();
  });
});

describe('UpdateTicker UI', () => {
  let statusHandler;

  beforeEach(() => {
    jest.clearAllMocks();
    statusHandler = null;
    window.electronAPI.getUpdateState.mockResolvedValue({
      status: 'idle',
      currentVersion: '1.0.0',
      version: null,
      percent: 0,
    });
    window.electronAPI.onUpdateStatus.mockImplementation((cb) => {
      statusHandler = cb;
    });
  });

  test('renders version chip and transitions through available -> downloading -> Restart to Update', async () => {
    render(<UpdateTicker />);

    const versionChip = await screen.findByText('v1.0.0');
    fireEvent.click(versionChip);
    expect(window.electronAPI.checkForUpdates).toHaveBeenCalledTimes(1);

    act(() => {
      statusHandler(null, {
        status: 'available',
        currentVersion: '1.0.0',
        version: '1.1.0',
        canAutoInstall: true,
        percent: 0,
      });
    });
    expect(screen.getByText('Update v1.1.0')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Update'));
    expect(window.electronAPI.downloadUpdate).toHaveBeenCalledTimes(1);

    act(() => {
      statusHandler(null, {
        status: 'downloading',
        currentVersion: '1.0.0',
        version: '1.1.0',
        percent: 65,
      });
    });
    expect(screen.getByText('Updating v1.1.0… 65%')).toBeInTheDocument();

    act(() => {
      statusHandler(null, {
        status: 'downloaded',
        currentVersion: '1.0.0',
        version: '1.1.0',
        canAutoInstall: true,
        percent: 100,
      });
    });
    const restartBtn = screen.getByText('Restart to Update');
    expect(restartBtn).toBeInTheDocument();
    fireEvent.click(restartBtn);
    expect(window.electronAPI.quitAndInstallUpdate).toHaveBeenCalledTimes(1);
  });

  test('renders Desktop App download link when running in web browser without electronAPI', () => {
    const savedApi = window.electronAPI;
    delete window.electronAPI;
    try {
      render(<UpdateTicker />);
      const link = screen.getByRole('link', { name: /Desktop App/i });
      expect(link).toHaveAttribute('href', 'https://github.com/psudeep/dev-tool-box/releases/latest');
    } finally {
      window.electronAPI = savedApi;
    }
  });
});
