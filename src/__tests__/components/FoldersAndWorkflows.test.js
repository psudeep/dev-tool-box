import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ApiTester from '../../components/ApiTester';
import { resetStorageCacheForTests } from '../../utils/storage';
import {
  createFolder,
  addFolderToCollection,
  renameFolderInCollection,
  upsertRequestInCollection,
  findRequestLocation,
  getAllCollectionRequests,
  deleteRequestFromCollection,
  parsePostmanTree,
  toPostmanItems,
} from '../../utils/collectionTree';
import {
  createAuthTemplateWorkflow,
  createWorkflowFromCollection,
  runWorkflowGraph,
  buildWorkflowSvg,
  exportWorkflowMermaid,
} from '../../utils/workflowEngine';

describe('Nested Collection Folders & Subfolders', () => {
  beforeEach(() => {
    localStorage.clear();
    resetStorageCacheForTests();
    jest.clearAllMocks();
    window.electronAPI.storeGetAllSync.mockReturnValue({});
  });

  test('supports direct root requests AND arbitrarily nested folders/subfolders with Postman round-trip', () => {
    let col = { id: 'col_az', name: 'Azure AD v2.0 Protocols', requests: [], folders: [] };

    // Add direct root request
    col = upsertRequestInCollection(col, null, {
      id: 'req_ropc',
      name: 'OAuth 2.0 ROPC',
      method: 'POST',
      url: 'https://login.microsoftonline.com/token',
    });

    // Add folder + nested subfolder + request inside subfolder
    const oauthFolder = createFolder('OAuth 2.0 Authorization Code Flow', { id: 'fld_oauth' });
    const subFolder = createFolder('Token Exchange', { id: 'fld_sub' });
    col = addFolderToCollection(col, null, oauthFolder);
    col = addFolderToCollection(col, 'fld_oauth', subFolder);
    col = upsertRequestInCollection(col, 'fld_sub', {
      id: 'req_token',
      name: 'Token Request - Auth Code',
      method: 'POST',
      url: 'https://login.microsoftonline.com/oauth2/v2.0/token',
    });

    expect(getAllCollectionRequests(col)).toHaveLength(2);
    const loc = findRequestLocation(col, 'req_token');
    expect(loc.folderId).toBe('fld_sub');
    expect(loc.folderPath).toEqual(['OAuth 2.0 Authorization Code Flow', 'Token Exchange']);

    // Rename folder
    col = renameFolderInCollection(col, 'fld_sub', 'Token Refresh');
    expect(findRequestLocation(col, 'req_token').folderPath).toEqual([
      'OAuth 2.0 Authorization Code Flow',
      'Token Refresh',
    ]);

    // Export to Postman v2.1 nested items & re-import preserving hierarchy
    const pmItems = toPostmanItems(col, (r) => ({
      name: r.name,
      request: { method: r.method, url: r.url },
    }));
    expect(pmItems[0].name).toBe('OAuth 2.0 Authorization Code Flow');
    expect(pmItems[0].item[0].name).toBe('Token Refresh');

    const reparsed = parsePostmanTree(pmItems, (item) => ({
      id: `re_${item.name}`,
      name: item.name,
      method: item.request.method,
      url: item.request.url,
    }));
    expect(reparsed.requests).toHaveLength(1);
    expect(reparsed.folders).toHaveLength(1);
    expect(reparsed.folders[0].folders).toHaveLength(1);

    // Delete nested request cleanly
    col = deleteRequestFromCollection(col, 'req_token');
    expect(getAllCollectionRequests(col)).toHaveLength(1);
  });

  test('renders folders, subfolders, and root requests in ApiTester sidebar and displays full breadcrumb', () => {
    const seededCols = [
      {
        id: 'col_az',
        name: 'Azure AD v2.0 Protocols',
        requests: [
          {
            id: 'req_root',
            name: 'OAuth 2.0 ROPC',
            method: 'POST',
            url: 'https://login.example.com/ropc',
            headers: [],
            params: [],
            bodyType: 'none',
          },
        ],
        folders: [
          {
            id: 'fld_1',
            name: 'OAuth 2.0 Authorization Code Flow',
            folders: [],
            requests: [
              {
                id: 'req_nested',
                name: 'Authorize Request',
                method: 'GET',
                url: 'https://login.example.com/authorize',
                headers: [],
                params: [],
                bodyType: 'none',
              },
            ],
          },
        ],
      },
    ];

    window.electronAPI.storeGetAllSync.mockReturnValue({ 'api-collections': seededCols });
    render(<ApiTester />);

    // Expand collection
    fireEvent.click(screen.getByText('Azure AD v2.0 Protocols'));
    expect(screen.getByText('OAuth 2.0 Authorization Code Flow')).toBeInTheDocument();
    expect(screen.getByText('OAuth 2.0 ROPC')).toBeInTheDocument();

    // Expand folder & open nested request
    fireEvent.click(screen.getByText('OAuth 2.0 Authorization Code Flow'));
    fireEvent.click(screen.getByText('Authorize Request'));

    // Breadcrumb shows collection -> folder -> request
    expect(screen.getAllByText('OAuth 2.0 Authorization Code Flow').length).toBeGreaterThanOrEqual(2);
  });
});

describe('Visual API Workflows Canvas, Live Runner & PNG/SVG/Mermaid Export', () => {
  beforeEach(() => {
    localStorage.clear();
    resetStorageCacheForTests();
    jest.clearAllMocks();
    window.electronAPI.storeGetAllSync.mockReturnValue({});
  });

  test('chains variables across HTTP blocks, runs assertions, and generates standalone SVG & Mermaid', async () => {
    const wf = createAuthTemplateWorkflow('Payment Auth Flow');

    const executeRequest = jest
      .fn()
      .mockResolvedValueOnce({
        error: false,
        status: 200,
        body: JSON.stringify({ access_token: 'jwt_chained_999' }),
      })
      .mockResolvedValueOnce({
        error: false,
        status: 200,
        body: JSON.stringify({ user: 'qa-lead', status: 'active' }),
      });

    const finalState = await runWorkflowGraph({
      workflow: wf,
      executeRequest,
      envVars: { base_url: 'https://api.example.com', client_id: 'medanta' },
    });

    expect(finalState.status).toBe('passed');
    expect(finalState.summary.totalRequests).toBe(2);
    expect(finalState.summary.passedTests).toBe(1);
    // Verify Step 2 received the chained Authorization Bearer token extracted from Step 1
    expect(executeRequest).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        url: 'https://api.example.com/v1/resource',
        headers: expect.objectContaining({ Authorization: 'Bearer jwt_chained_999' }),
      })
    );

    const { svg, width, height } = buildWorkflowSvg(wf, finalState, { envName: 'UAT' });
    expect(width).toBeGreaterThanOrEqual(680);
    expect(height).toBeGreaterThanOrEqual(320);
    expect(svg).toContain('Payment Auth Flow');
    expect(svg).toContain('ALL PASSED');

    const mermaid = exportWorkflowMermaid(wf);
    expect(mermaid).toContain('```mermaid');
    expect(mermaid).toContain('flowchart LR');
  });

  test('switches sidebar to Flows, loads HTTP API example, and runs workflow inside ApiTester', async () => {
    window.electronAPI.httpRequest.mockResolvedValue({
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      data: JSON.stringify({ headers: { host: 'postman-echo.com' } }),
      error: false,
    });

    render(<ApiTester />);

    // Switch sidebar to Flows tab
    fireEvent.click(screen.getByRole('tab', { name: /Flows/i }));
    fireEvent.click(screen.getByRole('button', { name: /\+ New Flow/i }));

    // Starter cards should appear on fresh flow
    expect(screen.getByRole('button', { name: /HTTP API example/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /HTTP API example/i }));

    expect(screen.getByText('Send POST Request to Echo')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export PNG/i })).toBeInTheDocument();

    // Run workflow live
    fireEvent.click(screen.getByRole('button', { name: /Run Flow/i }));

    await waitFor(() => {
      expect(screen.getByText(/✓ PASSED/i)).toBeInTheDocument();
    });
    expect(window.electronAPI.httpRequest).toHaveBeenCalledTimes(1);
  });

  test('creates a visual workflow from a collection containing nested folders', () => {
    const col = {
      id: 'col_nested',
      name: 'OAuth Suite',
      requests: [{ id: 'r1', name: 'Root Ping', method: 'GET', url: 'https://api.example.com/ping' }],
      folders: [
        {
          id: 'f1',
          name: 'Auth Flow',
          folders: [],
          requests: [{ id: 'r2', name: 'Login', method: 'POST', url: 'https://api.example.com/login' }],
        },
      ],
    };

    const wf = createWorkflowFromCollection(col);
    expect(wf.name).toBe('OAuth Suite Flow');
    // Start + 2 HTTP blocks + Evaluate + Display = 5 blocks
    expect(wf.nodes).toHaveLength(5);
    expect(wf.edges).toHaveLength(4);
  });
});
