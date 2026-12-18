import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ApiTester from '../../components/ApiTester';
import MarkdownPreview from '../../components/MarkdownPreview';
import { resetStorageCacheForTests } from '../../utils/storage';
import { generateCollectionReadme } from '../../utils/collectionReadme';
import { splitMarkdownSegments } from '../../components/MarkdownWithMermaid';

describe('Collection Pinned README & Mermaid workflow diagrams', () => {
  beforeEach(() => {
    localStorage.clear();
    resetStorageCacheForTests();
    jest.clearAllMocks();
    window.electronAPI.storeGetAllSync.mockReturnValue({});
  });

  test('auto-generates README with UAT/Prod URLs, auth methods, endpoints table, and Mermaid sequence diagram', () => {
    const col = {
      id: 'col_pay',
      name: 'Payment Platform APIs',
      requests: [
        {
          id: 'r1',
          name: 'T-1 Payment Webhook',
          method: 'POST',
          url: '{{base_url}}/v1/payment/webhook',
          authType: 'bearer',
          bodyType: 'raw',
        },
        {
          id: 'r2',
          name: 'T-2 Refund Status',
          method: 'GET',
          url: '{{base_url}}/v1/refund/status',
          authType: 'none',
          headers: [{ key: 'x-api-key', value: 'secret', enabled: true }],
          bodyType: 'none',
        },
      ],
    };
    const envs = [
      { id: 'none', name: 'No Environment', vars: [] },
      { id: 'e_uat', name: 'UAT Env', vars: [{ key: 'base_url', value: 'https://uat.payments.example.com' }] },
      { id: 'e_prod', name: 'Prod Env', vars: [{ key: 'base_url', value: 'https://payments.example.com' }] },
    ];

    const readme = generateCollectionReadme(col, envs);
    expect(readme.uatBaseUrl).toBe('https://uat.payments.example.com');
    expect(readme.prodBaseUrl).toBe('https://payments.example.com');
    expect(readme.authMethods).toContain('Bearer Token');
    expect(readme.authMethods).toContain('API Key (x-api-key)');
    expect(readme.content).toContain('T-1 Payment Webhook');
    expect(readme.content).toContain('```mermaid');
    expect(readme.content).toContain('sequenceDiagram');

    const segments = splitMarkdownSegments(readme.content);
    expect(segments.some((s) => s.type === 'mermaid')).toBe(true);
  });

  test('pins README inside collection sidebar, renders Mermaid diagram, and updates UAT/Prod URLs', async () => {
    const seededCols = [
      {
        id: 'col_1',
        name: 'THB Payment APIs',
        requests: [
          {
            id: 'req_1',
            name: 'Verify Token',
            method: 'GET',
            url: 'https://uat.thb.example.com/verify',
            authType: 'bearer',
            headers: [],
            params: [],
            bodyType: 'none',
          },
        ],
      },
    ];
    window.electronAPI.storeGetAllSync.mockReturnValue({
      'api-collections': seededCols,
    });

    render(<ApiTester />);

    // Expand the collection in the sidebar
    fireEvent.click(screen.getByText('THB Payment APIs'));

    // Pinned README item should appear at the top of the collection
    expect(screen.getByText('README')).toBeInTheDocument();
    expect(screen.getByText('DOCS')).toBeInTheDocument();

    // Open the Pinned README tab
    fireEvent.click(screen.getByText('README'));

    expect(screen.getByText(/Pinned README/i)).toBeInTheDocument();
    expect(screen.getByLabelText('UAT Base URL')).toHaveValue('https://uat.thb.example.com');
    expect(screen.getByLabelText('Prod Base URL')).toBeInTheDocument();

    // Verify Mermaid SVG diagram rendered in preview
    await waitFor(() => {
      expect(screen.getAllByTestId('mermaid-svg').length).toBeGreaterThan(0);
    });

    // Update Prod Base URL inline and switch to Split mode to insert a Flowchart
    fireEvent.change(screen.getByLabelText('Prod Base URL'), {
      target: { value: 'https://prod.thb.example.com' },
    });
    expect(screen.getByLabelText('Prod Base URL')).toHaveValue('https://prod.thb.example.com');

    fireEvent.click(screen.getByRole('button', { name: /^Split$/i }));
    fireEvent.click(screen.getByRole('button', { name: /\+ Flowchart/i }));

    await waitFor(() => {
      expect(screen.getAllByTestId('mermaid-svg').length).toBeGreaterThanOrEqual(2);
    });
  });

  test('renders Mermaid workflow diagrams inside Markdown Preview tool', async () => {
    render(<MarkdownPreview />);

    await waitFor(() => {
      expect(screen.getAllByTestId('mermaid-svg').length).toBeGreaterThan(0);
    });
  });
});
