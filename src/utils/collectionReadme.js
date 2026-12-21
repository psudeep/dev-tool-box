/**
 * Collection Pinned README generator & metadata extractor.
 * Builds a structured Markdown + Mermaid workflow document summarizing a collection's
 * UAT/Prod base URLs, authentication methods, API endpoints, and end-to-end sequence flow.
 */

import { getAllCollectionRequests } from './collectionTree';

export const MERMAID_TEMPLATES = {
  sequence: `\`\`\`mermaid
sequenceDiagram
    participant Client
    participant API as API Gateway
    participant Service as Core Service
    Client->>API: POST /auth/token (Credentials)
    API-->>Client: 200 OK (JWT Bearer Token)
    Client->>API: POST /v1/resource (Bearer Token)
    API->>Service: Validate & Process
    Service-->>API: Success Response
    API-->>Client: 200 OK (JSON Payload)
\`\`\``,
  flowchart: `\`\`\`mermaid
flowchart LR
    A[Client App] --> B{Authenticated?}
    B -- No --> C[POST /auth/login]
    C --> D[Receive JWT]
    D --> E[Call Protected APIs]
    B -- Yes --> E
    E --> F[200 OK Response]
\`\`\``,
  state: `\`\`\`mermaid
stateDiagram-v2
    [*] --> Initiated
    Initiated --> Pending: Create Request
    Pending --> Completed: Webhook / Callback
    Pending --> Failed: Timeout / Error
    Completed --> Refunded: Refund API
    Completed --> [*]
\`\`\``,
};

function sanitizeMermaidLabel(str) {
  return String(str || 'Request')
    .replace(/[\r\n:;<>#"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 44);
}

function detectAuthLabel(req) {
  if (req.authType === 'bearer') return 'Bearer Token';
  if (req.authType === 'basic') return 'Basic Auth';
  const hdrs = Array.isArray(req.headers) ? req.headers : [];
  const authHdr = hdrs.find((h) => h.enabled !== false && /^authorization$/i.test(h.key || '') && h.value);
  if (authHdr) {
    if (/^bearer\s/i.test(authHdr.value.trim())) return 'Bearer Token';
    if (/^basic\s/i.test(authHdr.value.trim())) return 'Basic Auth';
    return 'Authorization Header';
  }
  const apiKeyHdr = hdrs.find(
    (h) => h.enabled !== false && /^(x-api-key|api-key|apikey|x-auth-token)$/i.test((h.key || '').trim())
  );
  if (apiKeyHdr) return `API Key (${apiKeyHdr.key})`;
  return 'None';
}

export function extractCollectionAuthSummary(collection) {
  const counts = new Map();
  getAllCollectionRequests(collection).forEach(({ req }) => {
    const label = detectAuthLabel(req);
    counts.set(label, (counts.get(label) || 0) + 1);
  });
  return Array.from(counts.entries()).map(([method, count]) => ({ method, count }));
}

function extractOrigin(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return '';
  try {
    return new URL(trimmed).origin;
  } catch {
    return '';
  }
}

export function inferBaseUrls(collection, environments = []) {
  let uatBaseUrl = '';
  let prodBaseUrl = '';

  const colNameLower = (collection?.name || '').toLowerCase();
  const matchingEnvs = (environments || []).filter((e) => e && e.id !== 'none');

  // Prefer env whose name mentions this collection or uat/staging/prod
  matchingEnvs.forEach((env) => {
    const envName = (env.name || '').toLowerCase();
    (env.vars || []).forEach((v) => {
      const k = (v.key || '').toLowerCase();
      const val = (v.value || '').trim();
      if (!val || !/url|host|endpoint|base/i.test(k)) return;

      if (!uatBaseUrl && (/uat|stage|staging|beta|dev|qa|test/i.test(k) || /uat|stage|staging|beta|dev|qa|test/i.test(envName) || /uat|stage|beta|dev/i.test(val))) {
        uatBaseUrl = val;
      } else if (!prodBaseUrl && (/prod|live|production/i.test(k) || /prod|live/i.test(envName))) {
        prodBaseUrl = val;
      } else if (!uatBaseUrl && colNameLower && envName.includes(colNameLower.slice(0, 8))) {
        uatBaseUrl = val;
      }
    });
  });

  // Fall back to origins found in the collection's request URLs
  if (!uatBaseUrl || !prodBaseUrl) {
    getAllCollectionRequests(collection).forEach(({ req }) => {
      const origin = extractOrigin(req.url);
      if (!origin) return;
      if (!uatBaseUrl && /uat|stage|staging|beta|dev|qa|localhost/i.test(origin)) {
        uatBaseUrl = origin;
      } else if (!prodBaseUrl && !/uat|stage|staging|beta|dev|qa|localhost/i.test(origin)) {
        prodBaseUrl = origin;
      } else if (!uatBaseUrl) {
        uatBaseUrl = origin;
      }
    });
  }

  return {
    uatBaseUrl: uatBaseUrl || 'https://uat-api.example.com',
    prodBaseUrl: prodBaseUrl || 'https://api.example.com',
  };
}

export function generateWorkflowMermaid(collection) {
  const reqs = getAllCollectionRequests(collection)
    .map(({ req }) => req)
    .slice(0, 8);
  if (reqs.length === 0) {
    return MERMAID_TEMPLATES.sequence;
  }

  const lines = [
    '```mermaid',
    'sequenceDiagram',
    '    participant Client as Client / QA',
    `    participant API as ${sanitizeMermaidLabel(collection?.name || 'API Service')}`,
  ];

  reqs.forEach((req, idx) => {
    const method = (req.method || 'GET').toUpperCase();
    const label = sanitizeMermaidLabel(req.name || `Step ${idx + 1}`);
    lines.push(`    Client->>API: ${idx + 1}. ${method} ${label}`);
    lines.push(`    API-->>Client: 200 OK`);
  });

  lines.push('```');
  return lines.join('\n');
}

export function generateCollectionReadme(collection, environments = [], overrides = {}) {
  const name = collection?.name || 'API Collection';
  const reqEntries = getAllCollectionRequests(collection);
  const inferred = inferBaseUrls(collection, environments);
  const uatBaseUrl = overrides.uatBaseUrl ?? collection?.readme?.uatBaseUrl ?? inferred.uatBaseUrl;
  const prodBaseUrl = overrides.prodBaseUrl ?? collection?.readme?.prodBaseUrl ?? inferred.prodBaseUrl;
  const authSummary = extractCollectionAuthSummary(collection);

  const authBullets =
    authSummary.length > 0
      ? authSummary
          .map((a) => `- **${a.method}** — used by ${a.count} endpoint${a.count === 1 ? '' : 's'}`)
          .join('\n')
      : '- **No Auth configured yet** — configure Bearer Token, Basic Auth, or API Key headers per request.';

  const endpointRows =
    reqEntries.length > 0
      ? reqEntries
          .map(({ req: r, folderPath }) => {
            const method = `\`${(r.method || 'GET').toUpperCase()}\``;
            const prefix = folderPath.length ? `${folderPath.join(' / ')} / ` : '';
            const rName = `${prefix}${r.name || 'Untitled'}`.replace(/\|/g, '\\|');
            const rUrl = (r.url || '—').replace(/\|/g, '\\|');
            const auth = detectAuthLabel(r);
            const body = r.bodyType && r.bodyType !== 'none' ? r.bodyType : '—';
            return `| ${method} | ${rName} | \`${rUrl}\` | ${auth} | ${body} |`;
          })
          .join('\n')
      : '| `GET` | *(No requests added yet)* | — | — | — |';

  const content = [
    `# ${name}`,
    '',
    overrides.summary ||
      collection?.readme?.summary ||
      `Service API reference, environments, authentication methods, and end-to-end integration workflow for **${name}**.`,
    '',
    '## Environments & Base URLs',
    '',
    '| Environment | Base URL | Notes |',
    '|-------------|----------|-------|',
    `| **UAT / Staging** | \`${uatBaseUrl}\` | Pre-production QA & integration testing |`,
    `| **Production** | \`${prodBaseUrl}\` | Live production traffic |`,
    '',
    '## Authentication Methods',
    '',
    authBullets,
    '',
    '## API Endpoints Summary',
    '',
    '| Method | Name | Endpoint | Auth | Body |',
    '|--------|------|----------|------|------|',
    endpointRows,
    '',
    '## API Workflow Diagram',
    '',
    generateWorkflowMermaid(collection),
    '',
  ].join('\n');

  return {
    summary:
      overrides.summary ||
      collection?.readme?.summary ||
      `Service API reference and workflow guide for ${name}.`,
    uatBaseUrl,
    prodBaseUrl,
    authMethods: authSummary.map((a) => a.method),
    content,
    updatedAt: new Date().toISOString(),
  };
}
