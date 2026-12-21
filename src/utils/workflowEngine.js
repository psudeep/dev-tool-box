/**
 * Visual API Workflow data model, graph runner, Mermaid converter, and high-res 2x PNG / SVG exporter.
 */

import { getAllCollectionRequests, findFolderById } from './collectionTree';

const uid = (prefix = 'wf') =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

export const NODE_DIMENSIONS = {
  start: { width: 220, height: 108 },
  http: { width: 280, height: 164 },
  evaluate: { width: 270, height: 156 },
  delay: { width: 200, height: 96 },
  display: { width: 250, height: 144 },
};

export const METHOD_COLOR_MAP = {
  GET: '#61affe',
  POST: '#49cc90',
  PUT: '#fca130',
  PATCH: '#50e3c2',
  DELETE: '#f93e3e',
  HEAD: '#9012fe',
  OPTIONS: '#38bdf8',
};

export function createNode(type, x, y, overrides = {}) {
  const id = overrides.id || uid('nd');
  switch (type) {
    case 'start':
      return {
        id,
        type: 'start',
        title: 'Start',
        x,
        y,
        config: {
          trigger: 'Manual',
          inputs: [{ key: '', value: '' }],
        },
        ...overrides,
      };
    case 'http':
      return {
        id,
        type: 'http',
        title: overrides.title || 'HTTP Request',
        x,
        y,
        config: {
          collectionId: null,
          requestId: null,
          method: 'GET',
          url: 'https://httpbin.org/get',
          bodyRaw: '',
          authType: 'none',
          bearerToken: '',
          headers: [{ key: 'Content-Type', value: 'application/json', enabled: true }],
          extractions: [], // [{ varName: 'token', jsonPath: '$.access_token' }]
          ...(overrides.config || {}),
        },
      };
    case 'evaluate':
      return {
        id,
        type: 'evaluate',
        title: overrides.title || 'Evaluate',
        x,
        y,
        config: {
          assertions: [
            { id: uid('as'), label: 'Status code is 200', kind: 'status', expected: '200', path: '' },
          ],
          ...(overrides.config || {}),
        },
      };
    case 'delay':
      return {
        id,
        type: 'delay',
        title: overrides.title || 'Delay',
        x,
        y,
        config: {
          delayMs: 1000,
          ...(overrides.config || {}),
        },
      };
    case 'display':
    default:
      return {
        id,
        type: 'display',
        title: overrides.title || 'Display',
        x,
        y,
        config: {
          note: 'Shows test results and captured response summary',
          ...(overrides.config || {}),
        },
      };
  }
}

export function createEdge(fromNodeId, toNodeId, fromPort = 'out') {
  return {
    id: uid('ed'),
    fromNodeId,
    fromPort,
    toNodeId,
  };
}

export function createEmptyWorkflow(name = 'New Flow') {
  const startNode = createNode('start', 70, 170);
  return {
    id: uid('flow'),
    name,
    nodes: [startNode],
    edges: [],
    updatedAt: new Date().toISOString(),
  };
}

export function createExampleWorkflow(name = 'API Echo Verification Flow') {
  const nStart = createNode('start', 48, 130);
  const nHttp = createNode('http', 330, 102, {
    title: 'Send POST Request to Echo',
    config: {
      method: 'POST',
      url: 'https://postman-echo.com/post',
      bodyRaw: '{\n  "event": "order.paid",\n  "amount": 499\n}',
      headers: [{ key: 'Content-Type', value: 'application/json', enabled: true }],
      extractions: [{ varName: 'echo_host', jsonPath: '$.headers.host' }],
    },
  });
  const nEval = createNode('evaluate', 680, 106, {
    title: 'Evaluate',
    config: {
      assertions: [
        { id: uid('as'), label: 'Status code is 200', kind: 'status', expected: '200', path: '' },
        { id: uid('as'), label: 'Latency under 2000ms', kind: 'latency', expected: '2000', path: '' },
      ],
    },
  });
  const nDisplay = createNode('display', 1020, 112, {
    title: 'Display',
    config: { note: 'QA Verification Output' },
  });

  return {
    id: uid('flow'),
    name,
    nodes: [nStart, nHttp, nEval, nDisplay],
    edges: [
      createEdge(nStart.id, nHttp.id, 'out'),
      createEdge(nHttp.id, nEval.id, 'success'),
      createEdge(nEval.id, nDisplay.id, 'pass'),
    ],
    updatedAt: new Date().toISOString(),
  };
}

export function createAuthTemplateWorkflow(name = 'Auth Token → Protected API Flow') {
  const nStart = createNode('start', 48, 140);
  const nAuth = createNode('http', 320, 110, {
    title: 'POST Auth Token',
    config: {
      method: 'POST',
      url: '{{base_url}}/auth/token',
      bodyRaw: '{\n  "client_id": "{{client_id}}",\n  "grant_type": "client_credentials"\n}',
      headers: [{ key: 'Content-Type', value: 'application/json', enabled: true }],
      extractions: [{ varName: 'access_token', jsonPath: '$.access_token' }],
    },
  });
  const nApi = createNode('http', 660, 110, {
    title: 'GET Protected Resource',
    config: {
      method: 'GET',
      url: '{{base_url}}/v1/resource',
      authType: 'bearer',
      bearerToken: '{{access_token}}',
      headers: [{ key: 'Accept', value: 'application/json', enabled: true }],
      extractions: [],
    },
  });
  const nEval = createNode('evaluate', 1000, 114, {
    title: 'Assert 200 OK',
    config: {
      assertions: [
        { id: uid('as'), label: 'Status code is 200', kind: 'status', expected: '200', path: '' },
      ],
    },
  });
  const nDisplay = createNode('display', 1330, 120, {
    title: 'Release Summary',
    config: { note: 'Verified token handoff + API response' },
  });

  return {
    id: uid('flow'),
    name,
    nodes: [nStart, nAuth, nApi, nEval, nDisplay],
    edges: [
      createEdge(nStart.id, nAuth.id, 'out'),
      createEdge(nAuth.id, nApi.id, 'success'),
      createEdge(nApi.id, nEval.id, 'success'),
      createEdge(nEval.id, nDisplay.id, 'pass'),
    ],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Generate a ready-to-run visual workflow directly from a Collection (or a specific Folder inside it).
 */
export function createWorkflowFromCollection(collection, folderId = null) {
  if (!collection) return createEmptyWorkflow('New Flow');

  let reqEntries = [];
  let title = `${collection.name} Flow`;

  if (folderId) {
    const folder = findFolderById(collection, folderId);
    if (folder) {
      title = `${folder.name} Flow`;
      reqEntries = getAllCollectionRequests({ requests: folder.requests, folders: folder.folders });
    }
  } else {
    reqEntries = getAllCollectionRequests(collection);
  }

  const startNode = createNode('start', 48, 150);
  const nodes = [startNode];
  const edges = [];

  let prevId = startNode.id;
  let prevPort = 'out';
  const maxPerRow = 3;
  const colStep = 340;
  const rowStep = 240;

  reqEntries.slice(0, 12).forEach(({ req }, idx) => {
    const col = (idx + 1) % maxPerRow === 0 ? maxPerRow : (idx + 1) % maxPerRow;
    const row = Math.floor(idx / maxPerRow);
    const x = 320 + (idx % maxPerRow) * colStep;
    const y = 115 + row * rowStep;

    const httpNode = createNode('http', x, y, {
      title: req.name || `${req.method || 'GET'} Request`,
      config: {
        collectionId: collection.id,
        requestId: req.id,
        method: req.method || 'GET',
        url: req.url || '',
        bodyRaw: req.bodyRaw || '',
        authType: req.authType || 'none',
        bearerToken: req.bearerToken || '',
        headers: Array.isArray(req.headers) ? req.headers : [],
        extractions: [],
      },
    });
    // Suppress unused col warning cleanly
    void col;
    nodes.push(httpNode);
    edges.push(createEdge(prevId, httpNode.id, prevPort));
    prevId = httpNode.id;
    prevPort = 'success';
  });

  // Append Evaluate + Display nodes at the end of the chain
  const lastNode = nodes[nodes.length - 1];
  const evalNode = createNode('evaluate', lastNode.x + 340, lastNode.y, {
    title: 'Evaluate',
    config: {
      assertions: [
        { id: uid('as'), label: 'Status is 2xx', kind: 'status2xx', expected: '2xx', path: '' },
      ],
    },
  });
  const displayNode = createNode('display', evalNode.x + 330, evalNode.y + 6, {
    title: 'Display',
    config: { note: `${title} run summary` },
  });

  nodes.push(evalNode, displayNode);
  edges.push(createEdge(prevId, evalNode.id, prevPort));
  edges.push(createEdge(evalNode.id, displayNode.id, 'pass'));

  return {
    id: uid('flow'),
    name: title,
    nodes,
    edges,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Clean topological left-to-right auto-layout for readability and clean PNG exports.
 */
export function autoLayoutWorkflow(workflow) {
  const nodes = workflow.nodes || [];
  const edges = workflow.edges || [];
  const depthMap = new Map();

  const startNodes = nodes.filter((n) => n.type === 'start');
  const roots = startNodes.length ? startNodes : nodes.slice(0, 1);

  const queue = roots.map((r) => ({ id: r.id, depth: 0 }));
  while (queue.length > 0) {
    const { id, depth } = queue.shift();
    if (depthMap.has(id) && depthMap.get(id) >= depth) continue;
    if (depth > 25) continue;
    depthMap.set(id, depth);
    edges
      .filter((e) => e.fromNodeId === id)
      .forEach((e) => queue.push({ id: e.toNodeId, depth: depth + 1 }));
  }

  nodes.forEach((n) => {
    if (!depthMap.has(n.id)) depthMap.set(n.id, 1);
  });

  const columns = new Map();
  nodes.forEach((n) => {
    const d = depthMap.get(n.id) || 0;
    if (!columns.has(d)) columns.set(d, []);
    columns.get(d).push(n.id);
  });

  const positioned = nodes.map((n) => {
    const d = depthMap.get(n.id) || 0;
    const colIds = columns.get(d) || [n.id];
    const rowIdx = colIds.indexOf(n.id);
    return {
      ...n,
      x: 56 + d * 340,
      y: 90 + rowIdx * 220,
    };
  });

  return { ...workflow, nodes: positioned, updatedAt: new Date().toISOString() };
}

/**
 * Resolve simple JSONPath like `$.data.token` or `$.items[0].id` against an object.
 */
export function readJsonPath(obj, expr) {
  if (!obj || typeof obj !== 'object' || !expr) return undefined;
  const clean = String(expr).trim().replace(/^\$\.?/, '');
  if (!clean) return obj;
  const tokens = clean.match(/[^.[\]]+/g) || [];
  let cur = obj;
  for (const tok of tokens) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[tok];
  }
  return cur;
}

function interpolateWithVars(str, varsMap) {
  if (typeof str !== 'string') return '';
  return str.replace(/\{\{([\w.-]+)\}\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(varsMap, key) ? String(varsMap[key]) : match
  );
}

/**
 * Execute a visual workflow graph end-to-end with variable chaining and assertions.
 */
export async function runWorkflowGraph({
  workflow,
  executeRequest,
  envVars = {},
  onUpdate,
  signal,
}) {
  const runState = {
    status: 'running',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    nodes: {}, // nodeId -> { status: 'idle'|'running'|'pass'|'fail', durationMs, httpStatus, output, tests, extracted }
    edges: {}, // edgeId -> 'idle' | 'active' | 'pass' | 'fail'
    vars: { ...envVars },
    summary: { passedTests: 0, failedTests: 0, totalRequests: 0 },
  };

  const emit = () => onUpdate?.({ ...runState, nodes: { ...runState.nodes }, edges: { ...runState.edges }, vars: { ...runState.vars }, summary: { ...runState.summary } });

  const nodeMap = new Map((workflow.nodes || []).map((n) => [n.id, n]));
  const startNode = (workflow.nodes || []).find((n) => n.type === 'start') || workflow.nodes?.[0];

  if (!startNode) {
    runState.status = 'completed';
    runState.finishedAt = new Date().toISOString();
    return runState;
  }

  let lastHttp = null;
  let allTests = [];

  const executeNode = async (nodeId, depth = 0) => {
    if (signal?.aborted || depth > 40) return;
    const node = nodeMap.get(nodeId);
    if (!node) return;

    runState.nodes[nodeId] = { status: 'running' };
    emit();

    const t0 = Date.now();
    let outgoingPorts = ['out'];

    if (node.type === 'start') {
      (node.config?.inputs || []).forEach((inp) => {
        if (inp.key && inp.key.trim()) {
          runState.vars[inp.key.trim()] = inp.value ?? '';
        }
      });
      runState.nodes[nodeId] = { status: 'pass', durationMs: Date.now() - t0 };
      outgoingPorts = ['out'];
    } else if (node.type === 'delay') {
      const ms = Math.max(0, Math.min(30000, Number(node.config?.delayMs) || 0));
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
      });
      runState.nodes[nodeId] = { status: 'pass', durationMs: Date.now() - t0 };
      outgoingPorts = ['out'];
    } else if (node.type === 'http') {
      runState.summary.totalRequests++;
      const url = interpolateWithVars(node.config?.url || '', runState.vars);
      const bodyRaw = interpolateWithVars(node.config?.bodyRaw || '', runState.vars);
      const headers = {};
      (node.config?.headers || []).forEach((h) => {
        if (h.enabled !== false && h.key) {
          headers[interpolateWithVars(h.key, runState.vars)] = interpolateWithVars(h.value || '', runState.vars);
        }
      });
      if (node.config?.authType === 'bearer' && node.config?.bearerToken) {
        headers.Authorization = `Bearer ${interpolateWithVars(node.config.bearerToken, runState.vars)}`;
      }

      let res;
      try {
        res = await executeRequest({
          method: node.config?.method || 'GET',
          url,
          headers,
          body: bodyRaw,
        });
      } catch (err) {
        res = { error: true, status: 0, errorMessage: err?.message || 'Network Error', body: '' };
      }

      const elapsed = Date.now() - t0;
      let parsedBody = null;
      try {
        parsedBody = JSON.parse(res.body || '');
      } catch {
        parsedBody = null;
      }

      const extracted = {};
      if (parsedBody && Array.isArray(node.config?.extractions)) {
        node.config.extractions.forEach((ex) => {
          if (ex.varName && ex.jsonPath) {
            const val = readJsonPath(parsedBody, ex.jsonPath);
            if (val !== undefined) {
              runState.vars[ex.varName] = typeof val === 'object' ? JSON.stringify(val) : String(val);
              extracted[ex.varName] = runState.vars[ex.varName];
            }
          }
        });
      }

      const isOk = !res.error && res.status >= 200 && res.status < 300;
      lastHttp = {
        ...res,
        parsedBody,
        durationMs: elapsed,
        url,
        method: node.config?.method || 'GET',
      };

      runState.nodes[nodeId] = {
        status: isOk ? 'pass' : 'fail',
        durationMs: elapsed,
        httpStatus: res.error ? 'ERR' : res.status,
        output: (res.body || res.errorMessage || '').slice(0, 600),
        extracted,
      };
      outgoingPorts = isOk ? ['success', 'out'] : ['fail'];
    } else if (node.type === 'evaluate') {
      const assertions = node.config?.assertions || [];
      const tests = assertions.map((a) => {
        let passed = false;
        let detail = '';
        if (!lastHttp) {
          detail = 'No upstream HTTP response';
        } else if (a.kind === 'status2xx') {
          passed = !lastHttp.error && lastHttp.status >= 200 && lastHttp.status < 300;
          detail = `got ${lastHttp.error ? 'ERR' : lastHttp.status}`;
        } else if (a.kind === 'status') {
          passed = !lastHttp.error && String(lastHttp.status) === String(a.expected).trim();
          detail = `got ${lastHttp.error ? 'ERR' : lastHttp.status}`;
        } else if (a.kind === 'latency') {
          const limit = Number(a.expected) || 500;
          passed = (lastHttp.durationMs || 0) <= limit;
          detail = `${lastHttp.durationMs || 0}ms`;
        } else if (a.kind === 'contains') {
          passed = String(lastHttp.body || '').includes(String(a.expected || ''));
          detail = passed ? 'matched' : 'not found';
        } else if (a.kind === 'jsonPath') {
          const val = readJsonPath(lastHttp.parsedBody, a.path);
          passed = val !== undefined && String(val) === String(a.expected);
          detail = val === undefined ? 'missing' : String(val);
        }
        return { id: a.id, label: a.label || a.kind, passed, detail };
      });

      tests.forEach((t) => {
        if (t.passed) runState.summary.passedTests++;
        else runState.summary.failedTests++;
      });
      allTests = [...allTests, ...tests];

      const allPass = tests.every((t) => t.passed);
      runState.nodes[nodeId] = {
        status: allPass ? 'pass' : 'fail',
        durationMs: Date.now() - t0,
        tests,
      };
      outgoingPorts = allPass ? ['pass', 'out'] : ['fail'];
    } else if (node.type === 'display') {
      runState.nodes[nodeId] = {
        status: runState.summary.failedTests > 0 ? 'fail' : 'pass',
        durationMs: Date.now() - t0,
        tests: allTests,
        output: lastHttp ? `${lastHttp.method} ${lastHttp.status || 'ERR'} (${lastHttp.durationMs}ms)` : '',
      };
      outgoingPorts = ['out'];
    }

    emit();

    const nextEdges = (workflow.edges || []).filter(
      (e) => e.fromNodeId === nodeId && outgoingPorts.includes(e.fromPort || 'out')
    );

    for (const edge of nextEdges) {
      runState.edges[edge.id] = runState.nodes[nodeId]?.status === 'fail' ? 'fail' : 'pass';
      emit();
      await executeNode(edge.toNodeId, depth + 1);
    }
  };

  await executeNode(startNode.id, 0);

  const anyFailed = Object.values(runState.nodes).some((n) => n.status === 'fail');
  runState.status = signal?.aborted ? 'aborted' : anyFailed ? 'failed' : 'passed';
  runState.finishedAt = new Date().toISOString();
  emit();
  return runState;
}

/**
 * Convert a visual workflow graph into a Mermaid flowchart block (for pasting into Collection READMEs).
 */
export function exportWorkflowMermaid(workflow) {
  const esc = (s) => String(s || '').replace(/["\r\n]/g, ' ').trim();
  const lines = ['```mermaid', 'flowchart LR'];
  const idMap = new Map();
  (workflow.nodes || []).forEach((n, i) => {
    const mid = `N${i + 1}`;
    idMap.set(n.id, mid);
    const label =
      n.type === 'http'
        ? `${n.config?.method || 'GET'} ${esc(n.title)}`
        : esc(n.title || n.type);
    lines.push(`    ${mid}["${label}"]`);
  });
  (workflow.edges || []).forEach((e) => {
    const a = idMap.get(e.fromNodeId);
    const b = idMap.get(e.toNodeId);
    if (!a || !b) return;
    const lbl = e.fromPort && e.fromPort !== 'out' ? `|${e.fromPort}|` : '';
    lines.push(`    ${a} -->${lbl} ${b}`);
  });
  lines.push('```');
  return lines.join('\n');
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function truncateText(str, max = 34) {
  const s = String(str ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/**
 * Build a crisp, self-contained vector SVG of the workflow canvas (auto-cropped to bounding box)
 * ready for direct SVG download OR Retina 2x PNG rasterization.
 */
export function buildWorkflowSvg(workflow, runState = null, options = {}) {
  const isLight = options.themeMode === 'light';
  const envLabel = options.envName || 'No Environment';
  const nodes = workflow?.nodes || [];
  const edges = workflow?.edges || [];

  const pad = 48;
  const headerH = 56;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  nodes.forEach((n) => {
    const dim = NODE_DIMENSIONS[n.type] || { width: 240, height: 120 };
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + dim.width);
    maxY = Math.max(maxY, n.y + dim.height);
  });

  if (!nodes.length) {
    minX = 0; minY = 0; maxX = 640; maxY = 260;
  }

  const width = Math.max(680, Math.round(maxX - minX + pad * 2));
  const height = Math.max(320, Math.round(maxY - minY + pad * 2 + headerH));
  const offsetX = pad - minX;
  const offsetY = pad + headerH - minY;

  const palette = isLight
    ? {
        bg: '#f8fafc',
        dot: '#cbd5e1',
        headerBg: '#ffffff',
        cardBg: '#ffffff',
        cardBorder: '#cbd5e1',
        title: '#0f172a',
        muted: '#64748b',
        edge: '#94a3b8',
      }
    : {
        bg: '#0f1117',
        dot: '#262b38',
        headerBg: '#151821',
        cardBg: '#181c27',
        cardBorder: '#2d3548',
        title: '#eef1f7',
        muted: '#9ba5bc',
        edge: '#64748b',
      };

  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  // Draw Bezier edges
  const edgePaths = edges
    .map((e) => {
      const from = nodeById.get(e.fromNodeId);
      const to = nodeById.get(e.toNodeId);
      if (!from || !to) return '';
      const fDim = NODE_DIMENSIONS[from.type] || { width: 240, height: 120 };
      const tDim = NODE_DIMENSIONS[to.type] || { width: 240, height: 120 };

      const x1 = from.x + offsetX + fDim.width;
      const y1 =
        from.x !== undefined
          ? from.y + offsetY + (e.fromPort === 'fail' ? fDim.height * 0.68 : fDim.height * 0.45)
          : 0;
      const x2 = to.x + offsetX;
      const y2 = to.y + offsetY + tDim.height * 0.45;
      const dx = Math.max(48, Math.abs(x2 - x1) * 0.45);

      const eState = runState?.edges?.[e.id];
      const stroke =
        eState === 'pass'
          ? '#34d399'
          : eState === 'fail'
          ? '#f87171'
          : e.fromPort === 'fail'
          ? '#f87171'
          : palette.edge;

      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2 - 6;
      const portLabel =
        e.fromPort && e.fromPort !== 'out'
          ? `<text x="${midX}" y="${midY}" fill="${stroke}" font-size="10" font-weight="600" text-anchor="middle">${escapeXml(e.fromPort)}</text>`
          : '';

      return `<path d="M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}" fill="none" stroke="${stroke}" stroke-width="2.2" />${portLabel}`;
    })
    .join('\n');

  // Draw Node cards
  const nodeCards = nodes
    .map((n) => {
      const dim = NODE_DIMENSIONS[n.type] || { width: 240, height: 120 };
      const x = n.x + offsetX;
      const y = n.y + offsetY;
      const ns = runState?.nodes?.[n.id];

      const accentColor =
        n.type === 'start'
          ? '#e8955f'
          : n.type === 'http'
          ? '#3b82f6'
          : n.type === 'evaluate'
          ? '#a78bfa'
          : n.type === 'delay'
          ? '#fbbf24'
          : '#34d399';

      const borderStroke =
        ns?.status === 'pass'
          ? '#34d399'
          : ns?.status === 'fail'
          ? '#f87171'
          : palette.cardBorder;

      const lines = [];
      if (n.type === 'start') {
        lines.push(`Trigger: ${n.config?.trigger || 'Manual'}`);
        const activeInputs = (n.config?.inputs || []).filter((i) => i.key);
        lines.push(activeInputs.length ? `Inputs: ${activeInputs.map((i) => i.key).join(', ')}` : 'Click Run Flow to start');
      } else if (n.type === 'http') {
        lines.push(`${n.config?.method || 'GET'}  ${truncateText(n.config?.url || '', 30)}`);
        if (ns?.httpStatus) {
          lines.push(`Status: ${ns.httpStatus} · ${ns.durationMs || 0}ms`);
        } else if ((n.config?.extractions || []).length > 0) {
          lines.push(`Extracts: ${n.config.extractions.map((e) => e.varName).join(', ')}`);
        } else {
          lines.push('Ports: Success / Fail');
        }
      } else if (n.type === 'evaluate') {
        const tests = ns?.tests || n.config?.assertions || [];
        tests.slice(0, 3).forEach((t) => {
          const mark = t.passed === true ? '✓ ' : t.passed === false ? '✗ ' : '• ';
          lines.push(`${mark}${truncateText(t.label || t.kind, 32)}`);
        });
      } else if (n.type === 'delay') {
        lines.push(`Wait ${n.config?.delayMs || 1000} ms`);
      } else {
        if (ns?.tests?.length) {
          ns.tests.slice(0, 3).forEach((t) => {
            lines.push(`${t.passed ? 'PASSED' : 'FAILED'}: ${truncateText(t.label, 24)}`);
          });
        } else {
          lines.push(truncateText(n.config?.note || 'Display Output', 32));
        }
      }

      const bodySvg = lines
        .map(
          (line, idx) =>
            `<text x="${x + 14}" y="${y + 56 + idx * 19}" fill="${
              line.startsWith('PASSED') || line.startsWith('✓')
                ? '#34d399'
                : line.startsWith('FAILED') || line.startsWith('✗')
                ? '#f87171'
                : palette.muted
            }" font-family="Menlo, Monaco, monospace" font-size="11">${escapeXml(line)}</text>`
        )
        .join('');

      const badgeText =
        ns?.status === 'pass'
          ? 'PASS'
          : ns?.status === 'fail'
          ? 'FAIL'
          : n.type.toUpperCase();

      return `
        <g>
          <rect x="${x}" y="${y}" width="${dim.width}" height="${dim.height}" rx="10" fill="${palette.cardBg}" stroke="${borderStroke}" stroke-width="1.6" />
          <rect x="${x}" y="${y}" width="5" height="${dim.height}" rx="3" fill="${accentColor}" />
          <text x="${x + 14}" y="${y + 26}" fill="${palette.title}" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="13" font-weight="700">${escapeXml(truncateText(n.title || n.type, 24))}</text>
          <rect x="${x + dim.width - 56}" y="${y + 11}" width="44" height="19" rx="9" fill="${accentColor}28" />
          <text x="${x + dim.width - 34}" y="${y + 24}" fill="${accentColor}" font-family="Menlo, monospace" font-size="9.5" font-weight="700" text-anchor="middle">${escapeXml(badgeText)}</text>
          <line x1="${x + 6}" y1="${y + 36}" x2="${x + dim.width - 1}" y2="${y + 36}" stroke="${palette.cardBorder}" stroke-width="1" />
          ${bodySvg}
        </g>
      `;
    })
    .join('\n');

  const runBadge =
    runState?.status === 'passed'
      ? `<rect x="${width - 134}" y="15" width="110" height="26" rx="13" fill="#10b98126" stroke="#10b981" /><text x="${width - 79}" y="32" fill="#34d399" font-size="11" font-weight="700" text-anchor="middle">✓ ALL PASSED</text>`
      : runState?.status === 'failed'
      ? `<rect x="${width - 134}" y="15" width="110" height="26" rx="13" fill="#ef444426" stroke="#ef4444" /><text x="${width - 79}" y="32" fill="#f87171" font-size="11" font-weight="700" text-anchor="middle">✕ FAILED</text>`
      : `<text x="${width - 24}" y="32" fill="${palette.muted}" font-size="11" text-anchor="end">Dev Toolbox Flow</text>`;

  return {
    width,
    height,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <pattern id="wf-dots" width="20" height="20" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.2" fill="${palette.dot}" />
    </pattern>
  </defs>
  <rect width="${width}" height="${height}" fill="${palette.bg}" />
  <rect width="${width}" height="${height}" fill="url(#wf-dots)" />
  <rect x="0" y="0" width="${width}" height="${headerH}" fill="${palette.headerBg}" />
  <line x1="0" y1="${headerH}" x2="${width}" y2="${headerH}" stroke="${palette.cardBorder}" stroke-width="1" />
  <text x="24" y="27" fill="${palette.title}" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="15" font-weight="700">${escapeXml(workflow?.name || 'API Workflow')}</text>
  <text x="24" y="44" fill="${palette.muted}" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="11">${escapeXml(`${nodes.length} blocks · Env: ${envLabel} · ${new Date().toLocaleDateString()}`)}</text>
  ${runBadge}
  ${edgePaths}
  ${nodeCards}
</svg>`,
  };
}

/**
 * Rasterize the standalone vector workflow SVG onto a Retina 2x canvas and return an image/png Blob.
 */
export function renderWorkflowPngBlob(workflow, runState = null, options = {}) {
  const { width, height, svg } = buildWorkflowSvg(workflow, runState, options);
  const scale = options.scale || 2;

  return new Promise((resolve, reject) => {
    const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width * scale;
        canvas.height = height * scale;
        const ctx = canvas.getContext('2d');
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to encode PNG blob'));
        }, 'image/png');
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}
