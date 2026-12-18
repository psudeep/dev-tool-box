import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ApiTester from '../../components/ApiTester';
import { resetStorageCacheForTests } from '../../utils/storage';

const SAMPLE_POSTMAN_COLLECTION = JSON.stringify({
  info: {
    name: 'Payment APIs',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: [{ key: 'base_url', value: 'https://api.example.com' }],
  item: [
    {
      name: 'Verify Token',
      request: {
        method: 'GET',
        url: { raw: '{{base_url}}/v1/{{client}}/verify' },
      },
    },
  ],
});

describe('ApiTester', () => {
  beforeEach(() => {
    localStorage.clear();
    resetStorageCacheForTests();
    jest.clearAllMocks();
    window.electronAPI.storeGetAllSync.mockReturnValue({});
    window.electronAPI.httpRequest.mockResolvedValue({
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      data: '{"ok":true,"token":"valid"}',
      error: false,
    });
  });

  test('preserves cached response across tab switches and component remounts and supports saving snapshots', async () => {
    const { unmount } = render(<ApiTester />);

    const urlInput = screen.getByPlaceholderText(/Enter URL or paste cURL/i);
    fireEvent.change(urlInput, { target: { value: 'https://api.example.com/health' } });
    fireEvent.click(screen.getByText('Send'));

    await waitFor(() => {
      expect(screen.getByText('200 OK')).toBeInTheDocument();
    });

    // Save a named response snapshot
    fireEvent.click(screen.getByTitle('Save a named snapshot of this response'));
    const labelInput = screen.getByPlaceholderText(/200 OK/i);
    fireEvent.change(labelInput, { target: { value: 'Healthy Snapshot' } });
    fireEvent.click(screen.getByText('Save Response'));

    // Switch to another tab and back
    fireEvent.click(screen.getByTitle('New Request (Ctrl+T)'));
    expect(screen.getByText('Send request to get a response')).toBeInTheDocument();

    fireEvent.click(screen.getByText('health'));
    expect(screen.getByText('200 OK')).toBeInTheDocument();

    // Unmount and remount (simulating switching top-level Dev Toolbox tabs like Decoder -> API Tester)
    unmount();
    render(<ApiTester />);

    expect(screen.getByText('200 OK')).toBeInTheDocument();

    // Verify Saved tab lists the saved snapshot
    fireEvent.click(screen.getByText('Saved'));
    expect(screen.getByText('Healthy Snapshot')).toBeInTheDocument();
  });

  test('allows importing duplicate collection name via Replace or Copy with custom rename', () => {
    render(<ApiTester />);

    const openImportModal = () => {
      fireEvent.click(screen.getByTitle(/New Request, Import cURL/i));
      fireEvent.click(screen.getByText('Import Collection'));
    };

    // First import
    openImportModal();
    fireEvent.change(screen.getByPlaceholderText('Paste Postman collection JSON here...'), {
      target: { value: SAMPLE_POSTMAN_COLLECTION },
    });
    fireEvent.click(screen.getAllByText('Import Collection').pop());
    expect(screen.getByText('Payment APIs')).toBeInTheDocument();

    // Second import with same name -> conflict UI appears with Copy + custom rename
    openImportModal();
    fireEvent.change(screen.getByPlaceholderText('Paste Postman collection JSON here...'), {
      target: { value: SAMPLE_POSTMAN_COLLECTION },
    });

    expect(screen.getByText(/Import as Copy \(Duplicate\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Replace Existing Collection/i)).toBeInTheDocument();

    const renameInput = screen.getByLabelText('New Collection Name');
    expect(renameInput).toHaveValue('Payment APIs (Copy)');

    fireEvent.change(renameInput, { target: { value: 'Payment APIs v2' } });
    fireEvent.click(screen.getByText('Import as Copy'));
    expect(screen.getByText('Payment APIs v2')).toBeInTheDocument();

    // Third import with same name -> choose Replace Existing Collection
    openImportModal();
    fireEvent.change(screen.getByPlaceholderText('Paste Postman collection JSON here...'), {
      target: { value: SAMPLE_POSTMAN_COLLECTION },
    });
    fireEvent.click(screen.getByLabelText(/Replace Existing Collection/i));
    fireEvent.click(screen.getByText('Replace Collection'));

    // Still only 2 collections ("Payment APIs" replaced in-place + "Payment APIs v2")
    expect(screen.getByText('Payment APIs')).toBeInTheDocument();
    expect(screen.getByText('Payment APIs v2')).toBeInTheDocument();
  });

  test('opens inline variable editor on hover/click to edit existing or add new variable', () => {
    render(<ApiTester />);

    const urlInput = screen.getByPlaceholderText(/Enter URL or paste cURL/i);
    fireEvent.change(urlInput, {
      target: { value: '{{base_url}}/v1/{{client}}/verify' },
    });

    // Both variables appear as interactive chips
    const baseUrlChip = screen.getByText('{{base_url}}');
    expect(baseUrlChip).toBeInTheDocument();
    expect(screen.getByText('{{client}}')).toBeInTheDocument();

    // Hover/click chip to edit value
    fireEvent.click(baseUrlChip);
    const valInput = screen.getByPlaceholderText('Enter value for base_url...');
    fireEvent.change(valInput, { target: { value: 'https://staging.medanta.org' } });
    fireEvent.click(screen.getByText('Save'));

    // Resolved URL updates immediately
    expect(screen.getByText(/https:\/\/staging\.medanta\.org\/v1\/\{\{client\}\}\/verify/)).toBeInTheDocument();

    // Add a brand-new variable inline via "+ Add Variable"
    fireEvent.click(screen.getByText('+ Add Variable'));
    fireEvent.change(screen.getByLabelText('New variable name'), { target: { value: 'client' } });
    fireEvent.change(screen.getByLabelText('New variable value'), { target: { value: 'medanta' } });
    fireEvent.click(screen.getByText('Add'));

    expect(screen.getByText(/https:\/\/staging\.medanta\.org\/v1\/medanta\/verify/)).toBeInTheDocument();
  });
});
