import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ApiTester from '../../components/ApiTester';
import Decoder from '../../components/Decoder';
import { resetStorageCacheForTests } from '../../utils/storage';
import { parseJwtMeta, findJwtsInResponse } from '../../utils/jwtDetect';
import {
  computeJsonStructuralDiff,
  computeSideBySideLineDiff,
  buildDiffMarkdownReport,
} from '../../utils/responseDiff';
import {
  runLoadTest,
  exportLoadTestMarkdown,
  exportLoadTestCsv,
  exportLoadTestHtml,
} from '../../utils/loadTestEngine';

function makeTestJwt(payloadObj, headerObj = { alg: 'HS256', typ: 'JWT' }) {
  const b64url = (obj) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${b64url(headerObj)}.${b64url(payloadObj)}.test_signature_abc123`;
}

describe('JWT detection & 1-click Decoder handoff', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetStorageCacheForTests();
    jest.clearAllMocks();
    window.electronAPI.storeGetAllSync.mockReturnValue({});
  });

  test('parseJwtMeta detects valid & expired JWTs and finds nested response tokens', () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const validJwt = makeTestJwt({ sub: 'qa-user-42', role: 'admin', exp: nowSec + 3600 });
    const expiredJwt = makeTestJwt({ sub: 'old-user', exp: nowSec - 600 });

    const validMeta = parseJwtMeta(`Bearer ${validJwt}`);
    expect(validMeta).not.toBeNull();
    expect(validMeta.alg).toBe('HS256');
    expect(validMeta.isExpired).toBe(false);
    expect(validMeta.subject).toBe('qa-user-42');

    const expiredMeta = parseJwtMeta(expiredJwt);
    expect(expiredMeta.isExpired).toBe(true);
    expect(expiredMeta.expiresInText).toMatch(/expired/i);

    expect(parseJwtMeta('not-a-jwt-string')).toBeNull();

    const bodyStr = JSON.stringify({ data: { access_token: validJwt }, nested: [expiredJwt] });
    const found = findJwtsInResponse(bodyStr, { 'x-auth-token': validJwt });
    expect(found).toHaveLength(2);
    expect(found.map((f) => f.source)).toContain('header:x-auth-token');
    expect(found.map((f) => f.source)).toContain('nested[0]');
  });

  test('shows JWT badge on Bearer token and navigates to Decoder with token decoded in 1 click', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const token = makeTestJwt({ sub: 'medanta-qa', scope: 'payments', exp: nowSec + 7200 });

    render(
      <MemoryRouter initialEntries={['/api-tester']}>
        <Routes>
          <Route path="/api-tester" element={<ApiTester />} />
          <Route path="/decoder" element={<Decoder />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Authorization/i }));
    const authSelect = screen.getByDisplayValue('No Auth');
    fireEvent.change(authSelect, { target: { value: 'bearer' } });

    const tokenInput = screen.getByPlaceholderText(/Bearer token or \{\{TOKEN\}\}/i);
    fireEvent.change(tokenInput, { target: { value: token } });

    expect(screen.getByText(/JWT · HS256/i)).toBeInTheDocument();
    expect(screen.getByText(/sub: medanta-qa/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Inspect in Decoder/i }));

    await waitFor(() => {
      expect(screen.getByText('Base64 & JWT Decoder')).toBeInTheDocument();
    });
    expect(screen.getByText(/Back to API Tester/i)).toBeInTheDocument();
    // Payload editor should contain the decoded claim
    const editors = screen.getAllByTestId('codemirror-editor');
    expect(editors.some((el) => el.value.includes('medanta-qa'))).toBe(true);
  });

  test('detects JWT inside API response body and navigates to Decoder in 1 click', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const respToken = makeTestJwt({ sub: 'resp-user-9', exp: nowSec + 1800 });

    window.electronAPI.httpRequest.mockResolvedValueOnce({
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      data: JSON.stringify({ data: { access_token: respToken } }),
      error: false,
    });

    render(
      <MemoryRouter initialEntries={['/api-tester']}>
        <Routes>
          <Route path="/api-tester" element={<ApiTester />} />
          <Route path="/decoder" element={<Decoder />} />
        </Routes>
      </MemoryRouter>
    );

    const urlInput = screen.getByPlaceholderText(/Enter URL or paste cURL/i);
    fireEvent.change(urlInput, { target: { value: 'https://api.example.com/auth/login' } });
    fireEvent.click(screen.getByRole('button', { name: /^Send$/i }));

    await waitFor(() => {
      expect(screen.getByText(/data\.access_token/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Inspect in Decoder/i }));

    await waitFor(() => {
      expect(screen.getByText('Base64 & JWT Decoder')).toBeInTheDocument();
    });
    const editors = screen.getAllByTestId('codemirror-editor');
    expect(editors.some((el) => el.value.includes('resp-user-9'))).toBe(true);
  });
});

describe('Response Diff utility & ApiTester side-by-side comparison', () => {
  beforeEach(() => {
    localStorage.clear();
    resetStorageCacheForTests();
    jest.clearAllMocks();
    window.electronAPI.storeGetAllSync.mockReturnValue({});
  });

  test('computes JSON structural diff with ignoreVolatile and side-by-side line diff', () => {
    const baseline = { status: 'PENDING', amount: 100, timestamp: '2026-01-01T00:00:00Z', oldField: true };
    const current = { status: 'PAID', amount: 100, timestamp: '2026-01-02T00:00:00Z', newField: 'ok' };

    const withVolatile = computeJsonStructuralDiff(baseline, current, { ignoreVolatile: false });
    expect(withVolatile.stats.total).toBe(4);

    const ignoringVolatile = computeJsonStructuralDiff(baseline, current, { ignoreVolatile: true });
    expect(ignoringVolatile.stats).toEqual({ added: 1, removed: 1, changed: 1, total: 3 });

    const lineDiff = computeSideBySideLineDiff(
      JSON.stringify(baseline, null, 2),
      JSON.stringify(current, null, 2)
    );
    expect(lineDiff.stats.totalChanges).toBeGreaterThan(0);

    const md = buildDiffMarkdownReport({
      method: 'POST',
      url: 'https://api.example.com/pay',
      baselineLabel: 'Baseline v1',
      targetLabel: 'Current Response',
      baseline: { status: 200, time: 120, size: 80 },
      target: { status: 200, time: 210, size: 90 },
      jsonDiff: ignoringVolatile,
      lineDiffStats: lineDiff.stats,
    });
    expect(md).toContain('$.status');
    expect(md).toContain('+90 ms');
  });

  test('compares current response vs saved response snapshot side-by-side in ApiTester', async () => {
    window.electronAPI.httpRequest
      .mockResolvedValueOnce({
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        data: JSON.stringify({ orderStatus: 'PENDING', total: 450 }),
        error: false,
      })
      .mockResolvedValueOnce({
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        data: JSON.stringify({ orderStatus: 'COMPLETED', total: 450, receiptId: 'R-99' }),
        error: false,
      });

    render(<ApiTester />);
    const urlInput = screen.getByPlaceholderText(/Enter URL or paste cURL/i);
    fireEvent.change(urlInput, { target: { value: 'https://api.example.com/orders/1' } });

    // Send first response and save snapshot
    fireEvent.click(screen.getByRole('button', { name: /^Send$/i }));
    await waitFor(() => expect(screen.getByText(/200 OK/)).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    const snapInput = screen.getByPlaceholderText(/e\.g\. 200 OK/i);
    fireEvent.change(snapInput, { target: { value: 'Baseline Pending' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Response/i }));

    // Send second response (regression/change) and wait until response body renders
    fireEvent.click(screen.getByRole('button', { name: /^Send$/i }));
    await waitFor(() => {
      const editors = screen.getAllByTestId('codemirror-editor');
      expect(editors.some((el) => el.value.includes('COMPLETED'))).toBe(true);
    });

    // Open Saved tab and click Compare
    fireEvent.click(screen.getByRole('button', { name: /Saved/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Compare$/i }));

    expect(screen.getByRole('region', { name: /Side-by-side response diff/i })).toBeInTheDocument();
    expect(screen.getByText(/Baseline: Baseline Pending/)).toBeInTheDocument();

    // Switch to JSON Fields view to verify exact JSON path diff
    fireEvent.click(screen.getByRole('button', { name: /JSON Fields/i }));
    expect(screen.getByText('$.orderStatus')).toBeInTheDocument();
    expect(screen.getByText('$.receiptId')).toBeInTheDocument();
  });

  test('saving first baseline directly from the Diff tab renders without crashing', async () => {
    window.electronAPI.httpRequest.mockResolvedValueOnce({
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      data: JSON.stringify({ ok: true }),
      error: false,
    });

    render(<ApiTester />);
    const urlInput = screen.getByPlaceholderText(/Enter URL or paste cURL/i);
    fireEvent.change(urlInput, { target: { value: 'https://api.example.com/ping' } });
    fireEvent.click(screen.getByRole('button', { name: /^Send$/i }));
    await waitFor(() => expect(screen.getByText(/200 OK/)).toBeInTheDocument());

    // Open Diff tab BEFORE any saved responses exist, then save current response as baseline
    fireEvent.click(screen.getByRole('button', { name: /^Diff$/i }));
    fireEvent.click(screen.getByRole('button', { name: /\+ Save Current Response as Baseline/i }));
    const snapInput = screen.getByPlaceholderText(/e\.g\. 200 OK/i);
    fireEvent.change(snapInput, { target: { value: 'First Baseline' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Response/i }));

    expect(screen.getByText(/Baseline: First Baseline/)).toBeInTheDocument();
    expect(screen.getByText(/Bodies are identical/i)).toBeInTheDocument();
  });
});

describe('QA & Product Load Test engine and panel', () => {
  beforeEach(() => {
    localStorage.clear();
    resetStorageCacheForTests();
    jest.clearAllMocks();
    window.electronAPI.storeGetAllSync.mockReturnValue({});
  });

  test('executes concurrent requests, evaluates SLA + body assertions, and exports safe reports', async () => {
    let call = 0;
    const { report, samples } = await runLoadTest({
      executeOne: async () => {
        call++;
        if (call === 3) {
          return { error: false, status: 500, size: 32, body: '{"error":"db_timeout"}' };
        }
        return { error: false, status: 200, size: 64, body: '{"status":"ok"}' };
      },
      config: {
        totalRequests: 6,
        concurrency: 2,
        rampUpSec: 0,
        delayMs: 0,
        expectedStatus: '2xx',
        bodyContains: '"status":"ok"',
        slaP95Ms: 500,
        slaMaxErrorPct: 5,
      },
      meta: { method: 'GET', url: 'https://api.example.com/health<script>' },
    });

    expect(samples).toHaveLength(6);
    expect(report.succeeded).toBe(5);
    expect(report.failed).toBe(1);
    expect(report.statusCounts['200']).toBe(5);
    expect(report.statusCounts['500']).toBe(1);
    expect(report.sla.overallPass).toBe(false); // 16.7% error > 5% SLA
    expect(report.executiveSummary).toMatch(/SLA Breach/i);

    const md = exportLoadTestMarkdown(report);
    expect(md).toContain('FAIL (SLA Breach)');
    const csv = exportLoadTestCsv(samples);
    expect(csv.split('\n')).toHaveLength(7);
    const html = exportLoadTestHtml(report);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  test('runs load test inside ApiTester Load Test tab and displays PASS verdict', async () => {
    window.electronAPI.httpRequest.mockResolvedValue({
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      data: '{"status":"ok"}',
      error: false,
    });

    render(<ApiTester />);
    const urlInput = screen.getByPlaceholderText(/Enter URL or paste cURL/i);
    fireEvent.change(urlInput, { target: { value: 'https://api.example.com/checkout' } });

    fireEvent.click(screen.getByRole('button', { name: /Load Test/i }));
    fireEvent.change(screen.getByLabelText('Total Requests'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Concurrency'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Ramp-up seconds'), { target: { value: '0' } });

    fireEvent.click(screen.getByRole('button', { name: /Run Load Test/i }));

    await waitFor(() => {
      expect(screen.getByText(/PASS — MEETS SLA/i)).toBeInTheDocument();
    });
    expect(window.electronAPI.httpRequest).toHaveBeenCalledTimes(4);
    expect(screen.getAllByText(/100%/).length).toBeGreaterThan(0);
    expect(screen.getByText(/4 ok · 0 failed/)).toBeInTheDocument();
    expect(screen.getByText(/Latency Distribution/i)).toBeInTheDocument();
  });
});
