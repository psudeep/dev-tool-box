import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import CodeMirror from '@uiw/react-codemirror';
import { json } from '@codemirror/lang-json';
import { oneDark } from '@codemirror/theme-one-dark';
import axios from 'axios';
import { repairJson } from '../utils/jsonRepair';
import { storeGet, storeSet, storeGetString, storeSetString } from '../utils/storage';
import { getAccount } from '../utils/account';
import { parseJwtMeta, findJwtsInResponse } from '../utils/jwtDetect';
import { generateCollectionReadme } from '../utils/collectionReadme';
import {
  createFolder,
  getAllCollectionFolders,
  countCollectionRequests,
  findRequestLocation,
  addFolderToCollection,
  renameFolderInCollection,
  deleteFolderFromCollection,
  upsertRequestInCollection,
  updateRequestInCollection,
  deleteRequestFromCollection,
  parsePostmanTree,
  toPostmanItems,
} from '../utils/collectionTree';
import {
  createEmptyWorkflow,
  createWorkflowFromCollection,
} from '../utils/workflowEngine';
import ResponseDiffView from './ResponseDiffView';
import LoadTestPanel from './LoadTestPanel';
import CollectionReadmeView from './CollectionReadmeView';
import WorkflowCanvas from './WorkflowCanvas';
import './ApiTester.css';

function ApiTesterRouterBridge({ onNavigateReady }) {
  const navigate = useNavigate();
  useEffect(() => {
    onNavigateReady(navigate);
    return () => onNavigateReady(null);
  }, [navigate, onNavigateReady]);
  return null;
}

/* ── common HTTP headers for autocomplete ────────────── */
const COMMON_HEADERS = [
  'Accept', 'Accept-Charset', 'Accept-Encoding', 'Accept-Language',
  'Access-Control-Allow-Credentials', 'Access-Control-Allow-Headers',
  'Access-Control-Allow-Methods', 'Access-Control-Allow-Origin',
  'Access-Control-Expose-Headers', 'Access-Control-Max-Age',
  'Access-Control-Request-Headers', 'Access-Control-Request-Method',
  'Authorization', 'Cache-Control', 'Connection', 'Content-Disposition',
  'Content-Encoding', 'Content-Language', 'Content-Length',
  'Content-Location', 'Content-MD5', 'Content-Range',
  'Content-Security-Policy', 'Content-Transfer-Encoding',
  'Content-Type', 'Cookie', 'DNT', 'Date', 'ETag', 'Expect',
  'Expires', 'Forwarded', 'From', 'Host', 'If-Match',
  'If-Modified-Since', 'If-None-Match', 'If-Range',
  'If-Unmodified-Since', 'Keep-Alive', 'Location', 'Max-Forwards',
  'Origin', 'Pragma', 'Proxy-Authorization', 'Range', 'Referer',
  'Retry-After', 'Server', 'Set-Cookie', 'Strict-Transport-Security',
  'TE', 'Token', 'Trailer', 'Transfer-Encoding', 'Upgrade',
  'User-Agent', 'Vary', 'Via', 'WWW-Authenticate', 'Warning',
  'X-Api-Key', 'X-Content-Type-Options', 'X-Correlation-Id',
  'X-Csrf-Token', 'X-Forwarded-For', 'X-Forwarded-Host',
  'X-Forwarded-Proto', 'X-Frame-Options', 'X-Request-Id',
  'X-Requested-With', 'X-XSS-Protection',
];

/* ── tiny helpers ─────────────────────────────────────── */
const uid = () => Math.random().toString(36).slice(2, 10);

const METHOD_COLORS = {
  GET: '#61affe', POST: '#49cc90', PUT: '#fca130',
  PATCH: '#50e3c2', DELETE: '#f93e3e', HEAD: '#9012fe', OPTIONS: '#0d5aa7',
};

const lsGet = (k, d, opts) => storeGet(k, d, opts);
const lsSet = (k, v) => storeSet(k, v);

/* ── response cache (session memory + bounded localStorage) ── */
const SESSION_RESPONSE_CACHE = new Map();
const RESPONSE_CACHE_KEY = 'api-response-cache';
const MAX_PERSISTED_BODY_CHARS = 250000;
const MAX_CACHED_ENTRIES = 40;

const readPersistedResponseCache = () => lsGet(RESPONSE_CACHE_KEY, {});

const writePersistedResponseCache = (cacheObj) => {
  const entries = Object.entries(cacheObj);
  // Keep most recently updated entries within cap
  const trimmed = entries
    .sort((a, b) => (b[1]?.cachedAt || 0) - (a[1]?.cachedAt || 0))
    .slice(0, MAX_CACHED_ENTRIES);
  lsSet(RESPONSE_CACHE_KEY, Object.fromEntries(trimmed));
};

const getCachedResponse = (tabId, requestId, allowPersisted = true) => {
  if (tabId && SESSION_RESPONSE_CACHE.has(tabId)) return SESSION_RESPONSE_CACHE.get(tabId);
  if (requestId && SESSION_RESPONSE_CACHE.has(`req:${requestId}`)) {
    return SESSION_RESPONSE_CACHE.get(`req:${requestId}`);
  }
  if (!allowPersisted) return null;
  const persisted = readPersistedResponseCache();
  return (tabId && persisted[tabId]) || (requestId && persisted[`req:${requestId}`]) || null;
};

const storeCachedResponse = (tabId, requestId, response, persistToDisk = true) => {
  if (!response) return;
  if (tabId) SESSION_RESPONSE_CACHE.set(tabId, response);
  if (requestId) SESSION_RESPONSE_CACHE.set(`req:${requestId}`, response);
  if (!persistToDisk) return;

  const bodyStr = typeof response.bodyStr === 'string' ? response.bodyStr : '';
  if (bodyStr.length > MAX_PERSISTED_BODY_CHARS) return;

  const compact = {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers || {},
    bodyStr,
    time: response.time,
    size: response.size,
    timestamp: response.timestamp,
    error: Boolean(response.error),
    message: response.message || '',
    cachedAt: Date.now(),
  };
  const persisted = readPersistedResponseCache();
  if (tabId) persisted[tabId] = compact;
  if (requestId) persisted[`req:${requestId}`] = compact;
  writePersistedResponseCache(persisted);
};

const clearCachedResponseFor = (tabId, requestId) => {
  if (tabId) SESSION_RESPONSE_CACHE.delete(tabId);
  if (requestId) SESSION_RESPONSE_CACHE.delete(`req:${requestId}`);
  const persisted = readPersistedResponseCache();
  if (tabId) delete persisted[tabId];
  if (requestId) delete persisted[`req:${requestId}`];
  writePersistedResponseCache(persisted);
};

const getUniqueCollectionName = (baseName, existingCols) => {
  const taken = new Set(existingCols.map((c) => c.name.trim().toLowerCase()));
  const first = `${baseName} (Copy)`;
  if (!taken.has(first.toLowerCase())) return first;
  let n = 2;
  while (taken.has(`${baseName} (Copy ${n})`.toLowerCase())) n++;
  return `${baseName} (Copy ${n})`;
};

const extractRequestVars = (tab) => {
  if (!tab) return [];
  const found = new Set();
  const scan = (str) => {
    if (!str || typeof str !== 'string') return;
    const re = /\{\{([\w.-]+)\}\}/g;
    let m;
    while ((m = re.exec(str)) !== null) {
      found.add(m[1]);
    }
  };
  scan(tab.url);
  scan(tab.bearerToken);
  scan(tab.basicUser);
  scan(tab.basicPass);
  scan(tab.bodyRaw);
  (tab.params || []).forEach((p) => { scan(p.key); scan(p.value); });
  (tab.headers || []).forEach((h) => { scan(h.key); scan(h.value); });
  (tab.bodyForm || []).forEach((f) => { scan(f.key); scan(f.value); });
  return Array.from(found);
};

const tryFixJson = (s) => {
  const res = repairJson(s);
  return res.ok ? JSON.stringify(res.parsed, null, 2) : s;
};
const beautifyJson = (r) => {
  const res = repairJson(r);
  return res.ok ? JSON.stringify(res.parsed, null, 2) : r;
};
const validateJson = (r) => {
  if (!r.trim()) return null;
  try { JSON.parse(r); return null; } catch (e) { return e.message; }
};

const DEFAULT_ENVS = [{ id: 'none', name: 'No Environment', vars: [] }];
const DEFAULT_HEADERS = () => [
  { key: 'Content-Type', value: 'application/json', enabled: true },
  { key: '', value: '', enabled: true },
];

const newTab = (overrides = {}) => ({
  id: uid(),
  name: 'New Request',
  method: 'GET',
  url: '',
  params: [{ key: '', value: '', enabled: true }],
  headers: DEFAULT_HEADERS(),
  bodyType: 'none',
  bodyRaw: '',
  bodyForm: [{ key: '', value: '', enabled: true }],
  rawLang: 'JSON',
  authType: 'none',
  bearerToken: '',
  basicUser: '',
  basicPass: '',
  response: null,
  savedResponses: [],
  loading: false,
  dirty: false,
  reqTab: 'params',
  respTab: 'body',
  collectionId: null,
  requestId: null,
  ...overrides,
});

/* ── component ────────────────────────────────────────── */
export default function ApiTester() {
  const inRouter = useInRouterContext();
  const navigateRef = useRef(null);
  const handleNavigateReady = useCallback((navFn) => {
    navigateRef.current = navFn;
  }, []);

  const [diffBaselineId, setDiffBaselineId] = useState('');
  const [accountSummary, setAccountSummary] = useState(() => getAccount());

  useEffect(() => {
    const onAccountChanged = (e) => setAccountSummary(e?.detail || getAccount());
    const onWorkspaceReloaded = (e) => {
      const fresh = e?.detail;
      if (Array.isArray(fresh?.['api-collections'])) {
        setCollections(fresh['api-collections']);
      }
      if (Array.isArray(fresh?.['api-environments']) && fresh['api-environments'].length > 0) {
        setEnvironments(fresh['api-environments']);
      }
      if (Array.isArray(fresh?.['api-workflows'])) {
        setWorkflows(fresh['api-workflows']);
      }
    };
    window.addEventListener('dev-toolbox-account-changed', onAccountChanged);
    window.addEventListener('dev-toolbox-workspace-reloaded', onWorkspaceReloaded);
    return () => {
      window.removeEventListener('dev-toolbox-account-changed', onAccountChanged);
      window.removeEventListener('dev-toolbox-workspace-reloaded', onWorkspaceReloaded);
    };
  }, []);

  const openSettings = (tab = 'themes') => {
    window.dispatchEvent(new CustomEvent('dev-toolbox-open-settings', { detail: { tab } }));
  };

  const openCollectionReadme = (col) => {
    if (!col) return;
    // Ensure collection has an initialized README persisted on first open
    if (!col.readme || typeof col.readme.content !== 'string') {
      const initialReadme = generateCollectionReadme(col, environments);
      setCollections((prev) =>
        prev.map((c) => (c.id === col.id ? { ...c, readme: initialReadme } : c))
      );
    }
    const existing = tabs.find((t) => t.type === 'readme' && t.collectionId === col.id);
    if (existing) {
      setActiveId(existing.id);
      return;
    }
    addTab({
      type: 'readme',
      name: `${col.name} — README`,
      method: 'DOC',
      collectionId: col.id,
      requestId: `readme:${col.id}`,
      dirty: false,
    });
  };

  const updateCollectionReadme = (colId, nextReadme) => {
    setCollections((prev) =>
      prev.map((c) => (c.id === colId ? { ...c, readme: nextReadme } : c))
    );
  };

  /* response caching toggle (on by default) */
  const [cacheResponses, setCacheResponses] = useState(() => {
    const saved = storeGetString('api-cache-responses', '');
    return saved === '' ? true : saved === 'true';
  });

  /* tabs — hydrate cached responses so switching routes/tabs never wipes responses */
  const [tabs, setTabs] = useState(() => {
    const cacheEnabled = storeGetString('api-cache-responses', 'true') !== 'false';
    const rawTabs = lsGet('api-tabs', [newTab()], {
      isDefault: (v) =>
        Array.isArray(v) &&
        v.length === 1 &&
        !v[0]?.url &&
        !v[0]?.collectionId &&
        v[0]?.name === 'New Request',
    });
    return rawTabs.map((t) => ({
      ...t,
      savedResponses: Array.isArray(t.savedResponses) ? t.savedResponses : [],
      response: t.response || getCachedResponse(t.id, t.requestId, cacheEnabled),
      loading: false,
    }));
  });
  const [activeId, setActiveId] = useState(() => lsGet('api-active-tab', null) || tabs[0]?.id);
  const tabsRef = useRef(null);

  /* collections, folders, workflows & envs */
  const [sidebarMode, setSidebarMode] = useState('collections'); // 'collections' | 'flows'
  const [collections, setCollections] = useState(() => lsGet('api-collections', []));
  const [workflows, setWorkflows] = useState(() => lsGet('api-workflows', []));
  const [expandedCols, setExpandedCols] = useState({});
  const [expandedFolders, setExpandedFolders] = useState({});
  const [environments, setEnvironments] = useState(() =>
    lsGet('api-environments', DEFAULT_ENVS, {
      isDefault: (v) =>
        Array.isArray(v) &&
        v.length === 1 &&
        v[0]?.id === 'none' &&
        (!v[0].vars || v[0].vars.length === 0),
    })
  );
  const [activeEnvId, setActiveEnvId] = useState(() => storeGetString('api-active-env', 'none') || 'none');

  /* UI */
  const [methodOpen, setMethodOpen] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [copiedResp, setCopiedResp] = useState(false);
  const [toast, setToast] = useState('');
  const [history, setHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [showImportCurlModal, setShowImportCurlModal] = useState(false);
  const [importCurlText, setImportCurlText] = useState('');
  const [showImportColModal, setShowImportColModal] = useState(false);
  const [importColJson, setImportColJson] = useState('');
  const [importColError, setImportColError] = useState('');
  const [importColDragging, setImportColDragging] = useState(false);
  const [importColFileName, setImportColFileName] = useState('');
  const [importColConflictMode, setImportColConflictMode] = useState('copy'); // 'copy' | 'replace'
  const [importColCustomName, setImportColCustomName] = useState('');
  const importFileRef = useRef(null);

  /* save response modal */
  const [showSaveRespModal, setShowSaveRespModal] = useState(false);
  const [saveRespName, setSaveRespName] = useState('');

  /* variable hover/click inline editor popover */
  const [varPopover, setVarPopover] = useState(null); // { name, mode: 'edit'|'add', pinned: bool }
  const [varEditVal, setVarEditVal] = useState('');
  const [varTargetEnvId, setVarTargetEnvId] = useState('');
  const [varNewKey, setVarNewKey] = useState('');
  const [varNewVal, setVarNewVal] = useState('');
  const [showAddVarInPop, setShowAddVarInPop] = useState(false);
  const varPopoverRef = useRef(null);
  const varHoverTimerRef = useRef(null);

  /* modals */
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saveReqName, setSaveReqName] = useState('');
  const [saveToColId, setSaveToColId] = useState('');
  const [saveToFolderId, setSaveToFolderId] = useState('');
  const [showNewColModal, setShowNewColModal] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [newFolderModal, setNewFolderModal] = useState(null); // { colId, parentFolderId } | null
  const [newFolderName, setNewFolderName] = useState('');
  const [showEnvModal, setShowEnvModal] = useState(false);
  const [envSelId, setEnvSelId] = useState('none');
  const [newEnvName, setNewEnvName] = useState('');

  /* collection & folder context menu + rename */
  const [colMenuOpen, setColMenuOpen] = useState(null); // colId or null
  const [renamingCol, setRenamingCol] = useState(null); // { id, name } or null
  const [folderMenuOpen, setFolderMenuOpen] = useState(null); // folderId or null
  const [renamingFolder, setRenamingFolder] = useState(null); // { colId, id, name } or null
  const colMenuRef = useRef(null);
  const plusMenuRef = useRef(null);

  /* resizable split pane */
  const [reqHeight, setReqHeight] = useState(270);
  const isDragging = useRef(false);
  const dragStartY = useRef(0);
  const dragStartH = useRef(0);
  const mainRef = useRef(null);

  /* resizable history panel */
  const [historyWidth, setHistoryWidth] = useState(() => {
    const saved = parseInt(storeGetString('api-history-width', ''), 10);
    return Number.isFinite(saved) ? Math.max(180, Math.min(520, saved)) : 260;
  });
  const isHistDragging = useRef(false);
  const histDragStartX = useRef(0);
  const histDragStartW = useRef(0);

  const onHistResizerMouseDown = (e) => {
    e.preventDefault();
    isHistDragging.current = true;
    histDragStartX.current = e.clientX;
    histDragStartW.current = historyWidth;
    let latestW = historyWidth;
    const onMove = (ev) => {
      if (!isHistDragging.current) return;
      const delta = histDragStartX.current - ev.clientX;
      latestW = Math.max(180, Math.min(520, histDragStartW.current + delta));
      setHistoryWidth(latestW);
    };
    const onUp = () => {
      isHistDragging.current = false;
      storeSetString('api-history-width', String(latestW));
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
  };

  /* resizable sidebar */
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = storeGetString('api-sidebar-width', '');
    return saved ? parseInt(saved, 10) : 260;
  });
  const isSbDragging = useRef(false);
  const sbDragStartX = useRef(0);
  const sbDragStartW = useRef(0);

  const onSbResizerMouseDown = (e) => {
    e.preventDefault();
    isSbDragging.current = true;
    sbDragStartX.current = e.clientX;
    sbDragStartW.current = sidebarWidth;
    let latestW = sidebarWidth;
    const onMove = (ev) => {
      if (!isSbDragging.current) return;
      const delta = ev.clientX - sbDragStartX.current;
      latestW = Math.max(180, Math.min(500, sbDragStartW.current + delta));
      setSidebarWidth(latestW);
    };
    const onUp = () => {
      isSbDragging.current = false;
      storeSetString('api-sidebar-width', String(latestW));
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
  };

  const onResizerMouseDown = (e) => {
    e.preventDefault();
    isDragging.current = true;
    dragStartY.current = e.clientY;
    dragStartH.current = reqHeight;

    const onMove = (ev) => {
      if (!isDragging.current) return;
      const delta = ev.clientY - dragStartY.current;
      const maxH = mainRef.current
        ? Math.floor(mainRef.current.clientHeight * 0.78)
        : window.innerHeight * 0.78;
      setReqHeight(Math.max(90, Math.min(maxH, dragStartH.current + delta)));
    };
    const onUp = () => {
      isDragging.current = false;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.body.style.cursor = 'ns-resize';
    document.body.style.userSelect = 'none';
  };

  const methodRef = useRef(null);

  /* persist */
  useEffect(() => { lsSet('api-collections', collections); }, [collections]);
  useEffect(() => { lsSet('api-workflows', workflows); }, [workflows]);
  useEffect(() => { lsSet('api-environments', environments); }, [environments]);
  useEffect(() => { storeSetString('api-active-env', activeEnvId); }, [activeEnvId]);
  useEffect(() => { storeSetString('api-cache-responses', String(cacheResponses)); }, [cacheResponses]);
  useEffect(() => {
    // Keep session cache warm for every tab, and persist slim tab metadata + savedResponses
    tabs.forEach((t) => {
      if (t.response) {
        storeCachedResponse(t.id, t.requestId, t.response, cacheResponses);
      }
    });
    const slim = tabs.map((t) => ({ ...t, response: null, loading: false }));
    lsSet('api-tabs', slim);
    lsSet('api-active-tab', activeId);
  }, [tabs, activeId, cacheResponses]);

  /* active tab helpers */
  const at = tabs.find(t => t.id === activeId) || tabs[0] || newTab();

  const UI_ONLY_TAB_KEYS = new Set(['reqTab', 'respTab', 'response', 'loading', 'savedResponses']);
  const upd = useCallback((updates) => {
    const marksDirty = Object.keys(updates).some((k) => !UI_ONLY_TAB_KEYS.has(k));
    setTabs(prev => prev.map(t =>
      t.id === activeId
        ? { ...t, ...updates, dirty: marksDirty && t.requestId ? true : t.dirty }
        : t
    ));
  }, [activeId]);

  /* close dropdowns on outside click */
  useEffect(() => {
    const h = (e) => {
      if (methodRef.current && !methodRef.current.contains(e.target)) setMethodOpen(false);
      if (colMenuRef.current && !colMenuRef.current.contains(e.target)) setColMenuOpen(null);
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target)) setPlusMenuOpen(false);
      if (varPopoverRef.current && !varPopoverRef.current.contains(e.target)) {
        setVarPopover(null);
        setShowAddVarInPop(false);
      }
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  /* ── tab management ─────────────────────────────────── */
  const addTab = (override) => {
    const t = newTab(override);
    setTabs(prev => [...prev, t]);
    setActiveId(t.id);
  };

  const closeTab = (id, e) => {
    e.stopPropagation();
    setTabs(prev => {
      const next = prev.filter(t => t.id !== id);
      if (next.length === 0) { const t = newTab(); return [t]; }
      return next;
    });
    if (activeId === id) {
      const idx = tabs.findIndex(t => t.id === id);
      const next = tabs[idx + 1] || tabs[idx - 1];
      if (next) setActiveId(next.id);
    }
  };

  const duplicateTab = () => {
    const t = newTab({ ...at, id: uid(), name: at.name + ' Copy', response: null, loading: false });
    setTabs(prev => [...prev, t]);
    setActiveId(t.id);
  };

  /* ── cURL import ─────────────────────────────────────── */
  const parseCurlCommand = (raw) => {
    // Normalize: join continuation lines, collapse whitespace
    let cmd = raw.replace(/\\\s*\n/g, ' ').replace(/\s+/g, ' ').trim();
    if (cmd.startsWith('curl ')) cmd = cmd.substring(5).trim();

    let method = 'GET';
    let url = '';
    const headers = [];
    let bodyRaw = '';
    let authType = 'none';
    let bearerToken = '';
    let basicUser = '';
    let basicPass = '';

    // Tokenize respecting quotes
    const tokens = [];
    let i = 0;
    while (i < cmd.length) {
      if (cmd[i] === ' ') { i++; continue; }
      if (cmd[i] === "'" || cmd[i] === '"') {
        const q = cmd[i];
        let j = i + 1;
        let val = '';
        while (j < cmd.length && cmd[j] !== q) { val += cmd[j]; j++; }
        tokens.push(val);
        i = j + 1;
      } else {
        let j = i;
        while (j < cmd.length && cmd[j] !== ' ') j++;
        tokens.push(cmd.slice(i, j));
        i = j;
      }
    }

    // Parse tokens
    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      if (tok === '-X' || tok === '--request') {
        method = (tokens[++t] || 'GET').toUpperCase();
      } else if (tok === '-H' || tok === '--header') {
        const hdr = tokens[++t] || '';
        const colonIdx = hdr.indexOf(':');
        if (colonIdx > 0) {
          const key = hdr.slice(0, colonIdx).trim();
          const value = hdr.slice(colonIdx + 1).trim();
          // Detect auth from header
          if (key.toLowerCase() === 'authorization') {
            if (value.toLowerCase().startsWith('bearer ')) {
              authType = 'bearer';
              bearerToken = value.slice(7);
            } else if (value.toLowerCase().startsWith('basic ')) {
              authType = 'basic';
              try {
                const decoded = atob(value.slice(6));
                const sepIdx = decoded.indexOf(':');
                basicUser = sepIdx >= 0 ? decoded.slice(0, sepIdx) : decoded;
                basicPass = sepIdx >= 0 ? decoded.slice(sepIdx + 1) : '';
              } catch { /* keep raw */ }
            } else if (value.toLowerCase().startsWith('token ') || value.toLowerCase().startsWith('token=')) {
              // Token-style auth (e.g. "Token token=xxx")
              authType = 'bearer';
              bearerToken = value.replace(/^Token\s+token=/i, '').replace(/^Token\s+/i, '');
            } else {
              headers.push({ key, value, enabled: true });
            }
          } else {
            headers.push({ key, value, enabled: true });
          }
        }
      } else if (tok === '-d' || tok === '--data' || tok === '--data-raw' || tok === '--data-binary') {
        bodyRaw = tokens[++t] || '';
        if (method === 'GET') method = 'POST';
      } else if (tok === '-u' || tok === '--user') {
        const cred = tokens[++t] || '';
        const sepIdx = cred.indexOf(':');
        authType = 'basic';
        basicUser = sepIdx >= 0 ? cred.slice(0, sepIdx) : cred;
        basicPass = sepIdx >= 0 ? cred.slice(sepIdx + 1) : '';
      } else if (tok === '--location' || tok === '-L' || tok === '--compressed' || tok === '-s' || tok === '--silent' || tok === '-k' || tok === '--insecure' || tok === '-v' || tok === '--verbose') {
        // Skip flags with no argument
      } else if (tok.startsWith('http://') || tok.startsWith('https://')) {
        url = tok;
      } else if (!tok.startsWith('-') && !url) {
        url = tok;
      }
    }

    // Build headers array (add empty row at end for UX)
    const hasContentType = headers.some(h => h.key.toLowerCase() === 'content-type');
    if (bodyRaw && !hasContentType) {
      headers.unshift({ key: 'Content-Type', value: 'application/json', enabled: true });
    }
    if (!headers.some(h => h.key.toLowerCase() === 'content-type')) {
      headers.unshift({ key: 'Content-Type', value: 'application/json', enabled: true });
    }
    headers.push({ key: '', value: '', enabled: true });

    // Extract params from URL
    const params = [];
    try {
      const u = new URL(url);
      u.searchParams.forEach((v, k) => params.push({ key: k, value: v, enabled: true }));
      url = u.origin + u.pathname;
    } catch { /* keep url as-is */ }
    params.push({ key: '', value: '', enabled: true });

    return {
      method,
      url,
      headers,
      params,
      bodyType: bodyRaw ? 'raw' : 'none',
      bodyRaw: bodyRaw ? beautifyJson(bodyRaw) : '',
      authType,
      bearerToken,
      basicUser,
      basicPass,
    };
  };

  const doImportCurl = () => {
    if (!importCurlText.trim()) return;
    const parsed = parseCurlCommand(importCurlText);
    const name = parsed.url
      ? (parsed.url.split('/').filter(Boolean).pop() || 'Imported Request')
      : 'Imported Request';
    addTab({ ...parsed, name });
    setImportCurlText('');
    setShowImportCurlModal(false);
  };

  /* ── Postman collection import ─────────────────────── */
  const parsePostmanRequest = (item) => {
    const req = item.request || {};
    const method = (req.method || 'GET').toUpperCase();

    // URL — use raw string
    const rawUrl = typeof req.url === 'string' ? req.url : req.url?.raw || '';

    // Headers
    const headers = (req.header || []).map(h => ({
      key: h.key || '',
      value: h.value || '',
      enabled: !h.disabled,
    }));
    headers.push({ key: '', value: '', enabled: true });

    // Query params
    const params = [];
    if (req.url?.query) {
      req.url.query.forEach(q => {
        params.push({ key: q.key || '', value: q.value || '', enabled: !q.disabled });
      });
    }
    params.push({ key: '', value: '', enabled: true });

    // Strip query string from URL if params were extracted
    let cleanUrl = rawUrl;
    if (params.length > 1) {
      const qIdx = rawUrl.indexOf('?');
      if (qIdx > 0) cleanUrl = rawUrl.slice(0, qIdx);
    }

    // Body
    let bodyType = 'none';
    let bodyRaw = '';
    let bodyForm = [{ key: '', value: '', enabled: true }];
    if (req.body) {
      if (req.body.mode === 'raw') {
        bodyType = 'raw';
        bodyRaw = req.body.raw || '';
      } else if (req.body.mode === 'formdata') {
        bodyType = 'form-data';
        bodyForm = [
          ...(req.body.formdata || []).map((f) => ({
            key: f.key || '',
            value: f.value || '',
            enabled: !f.disabled,
          })),
          { key: '', value: '', enabled: true },
        ];
      } else if (req.body.mode === 'urlencoded') {
        bodyType = 'x-www-form-urlencoded';
        bodyForm = [
          ...(req.body.urlencoded || []).map((f) => ({
            key: f.key || '',
            value: f.value || '',
            enabled: !f.disabled,
          })),
          { key: '', value: '', enabled: true },
        ];
      }
    }

    // Auth
    let authType = 'none';
    let bearerToken = '';
    let basicUser = '';
    let basicPass = '';
    if (req.auth) {
      if (req.auth.type === 'bearer') {
        authType = 'bearer';
        const tokenEntry = (req.auth.bearer || []).find(b => b.key === 'token');
        bearerToken = tokenEntry?.value || '';
      } else if (req.auth.type === 'basic') {
        authType = 'basic';
        const userEntry = (req.auth.basic || []).find(b => b.key === 'username');
        const passEntry = (req.auth.basic || []).find(b => b.key === 'password');
        basicUser = userEntry?.value || '';
        basicPass = passEntry?.value || '';
      }
    }

    return {
      id: uid(),
      name: item.name || 'Untitled Request',
      method,
      url: cleanUrl,
      headers,
      params,
      bodyType,
      bodyRaw,
      bodyForm,
      authType,
      bearerToken,
      basicUser,
      basicPass,
    };
  };

  // Recursively flatten nested folders
  const flattenPostmanItems = (items) => {
    const result = [];
    for (const item of items || []) {
      if (item.item) {
        // It's a folder — recurse
        result.push(...flattenPostmanItems(item.item));
      } else if (item.request) {
        result.push(item);
      }
    }
    return result;
  };

  const syncImportConflictDefaults = (jsonStr) => {
    try {
      const parsed = JSON.parse(jsonStr);
      const colName = (parsed.info?.name || 'Imported Collection').trim();
      const existing = collections.find(
        (c) => c.name.trim().toLowerCase() === colName.toLowerCase()
      );
      if (existing) {
        setImportColConflictMode('copy');
        setImportColCustomName(getUniqueCollectionName(colName, collections));
      } else {
        setImportColCustomName('');
      }
    } catch {
      setImportColCustomName('');
    }
  };

  const doImportCollection = (jsonStr) => {
    let data;
    try {
      data = JSON.parse(jsonStr);
    } catch (e) {
      setImportColError('Invalid JSON: ' + e.message);
      return;
    }

    // Validate it looks like a Postman collection
    if (!data.info?.name && !data.item) {
      setImportColError('This doesn\'t look like a Postman collection. Expected "info.name" and "item" array.');
      return;
    }

    const baseColName = (data.info?.name || 'Imported Collection').trim();
    const existingCol = collections.find(
      (c) => c.name.trim().toLowerCase() === baseColName.toLowerCase()
    );

    // Preserve Postman v2.1 nested folders & subfolders
    const { requests, folders } = parsePostmanTree(data.item, parsePostmanRequest);
    const totalImported = countCollectionRequests({ requests, folders });

    let finalName = baseColName;

    if (existingCol && importColConflictMode === 'replace') {
      // Replace existing collection's requests & folders in-place
      setCollections((prev) =>
        prev.map((c) => (c.id === existingCol.id ? { ...c, requests, folders } : c))
      );
      setExpandedCols((prev) => ({ ...prev, [existingCol.id]: true }));
      finalName = existingCol.name;

      // Update or create its matching environment
      if (data.variable && data.variable.length > 0) {
        const envName = `${finalName} Env`;
        const envVars = data.variable.map((v) => ({
          key: v.key || '',
          value: v.value || '',
        }));
        const existingEnv = environments.find(
          (e) => e.name.trim().toLowerCase() === envName.toLowerCase()
        );
        if (existingEnv) {
          setEnvironments((prev) =>
            prev.map((e) => (e.id === existingEnv.id ? { ...e, vars: envVars } : e))
          );
          setActiveEnvId(existingEnv.id);
        } else {
          const envId = uid();
          setEnvironments((prev) => [...prev, { id: envId, name: envName, vars: envVars }]);
          setActiveEnvId(envId);
        }
      }
      setToast(`Replaced collection "${finalName}" (${totalImported} requests)`);
      setTimeout(() => setToast(''), 2800);
    } else {
      // New collection OR duplicate copy with custom name
      if (existingCol) {
        const candidateName = importColCustomName.trim();
        if (!candidateName) {
          setImportColError('Please enter a name for the duplicated collection.');
          return;
        }
        const nameStillTaken = collections.some(
          (c) => c.name.trim().toLowerCase() === candidateName.toLowerCase()
        );
        if (nameStillTaken) {
          setImportColError(`A collection named "${candidateName}" already exists. Choose a different name or select Replace.`);
          return;
        }
        finalName = candidateName;
      }

      const colId = uid();
      const col = { id: colId, name: finalName, requests, folders };
      setCollections((prev) => [...prev, col]);
      setExpandedCols((prev) => ({ ...prev, [colId]: true }));

      // Import collection-level variables as an environment
      if (data.variable && data.variable.length > 0) {
        const envId = uid();
        const envVars = data.variable.map((v) => ({
          key: v.key || '',
          value: v.value || '',
        }));
        const env = { id: envId, name: `${finalName} Env`, vars: envVars };
        setEnvironments((prev) => [...prev, env]);
        setActiveEnvId(envId);
      }
      setToast(`Imported "${finalName}" (${totalImported} requests)`);
      setTimeout(() => setToast(''), 2800);
    }

    // Reset and close
    setImportColJson('');
    setImportColError('');
    setImportColFileName('');
    setImportColCustomName('');
    setImportColConflictMode('copy');
    setShowImportColModal(false);
  };

  const handleImportFile = (file) => {
    if (!file) return;
    if (!file.name.endsWith('.json')) {
      setImportColError('Please select a .json file');
      return;
    }
    setImportColFileName(file.name);
    setImportColError('');
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target.result;
      setImportColJson(text);
      syncImportConflictDefaults(text);
    };
    reader.onerror = () => setImportColError('Failed to read file');
    reader.readAsText(file);
  };

  /* ── env interpolation & inline variable editor ─────── */
  const getEnvVarValue = useCallback((key) => {
    const env = environments.find((e) => e.id === activeEnvId);
    if (!env) return undefined;
    const found = env.vars.find((v) => v.key === key);
    return found ? found.value : undefined;
  }, [environments, activeEnvId]);

  const interpolate = useCallback((str) => {
    if (!str) return str;
    const env = environments.find((e) => e.id === activeEnvId);
    if (!env) return str;
    return str.replace(/\{\{([\w.-]+)\}\}/g, (_, k) => {
      const v = env.vars.find((item) => item.key === k);
      return v ? v.value : `{{${k}}}`;
    });
  }, [environments, activeEnvId]);

  const pickDefaultWritableEnvId = () => {
    if (activeEnvId && activeEnvId !== 'none') return activeEnvId;
    const firstReal = environments.find((e) => e.id !== 'none');
    return firstReal ? firstReal.id : '__new__';
  };

  const openVarPopover = (name, { mode = 'edit', pinned = false } = {}) => {
    if (varHoverTimerRef.current) {
      clearTimeout(varHoverTimerRef.current);
      varHoverTimerRef.current = null;
    }
    const targetId = pickDefaultWritableEnvId();
    const targetEnv = environments.find((e) => e.id === targetId);
    const existing = targetEnv?.vars.find((v) => v.key === name);
    setVarTargetEnvId(targetId);
    setVarEditVal(existing ? existing.value : '');
    setVarNewKey('');
    setVarNewVal('');
    setShowAddVarInPop(mode === 'add');
    setVarPopover((prev) => ({
      name,
      mode,
      pinned: pinned || (prev?.name === name && prev?.pinned) || mode === 'add',
    }));
  };

  const scheduleCloseVarPopover = () => {
    if (varHoverTimerRef.current) clearTimeout(varHoverTimerRef.current);
    varHoverTimerRef.current = setTimeout(() => {
      setVarPopover((prev) => {
        if (!prev || prev.pinned) return prev;
        return null;
      });
    }, 220);
  };

  const cancelCloseVarPopover = () => {
    if (varHoverTimerRef.current) {
      clearTimeout(varHoverTimerRef.current);
      varHoverTimerRef.current = null;
    }
  };

  const upsertEnvVariable = (keyName, valueStr, chosenEnvId) => {
    const cleanKey = (keyName || '').trim();
    if (!cleanKey) return false;

    if (!chosenEnvId || chosenEnvId === 'none' || chosenEnvId === '__new__') {
      const envId = uid();
      const newEnv = { id: envId, name: 'Default Env', vars: [{ key: cleanKey, value: valueStr }] };
      setEnvironments((prev) => [...prev, newEnv]);
      setActiveEnvId(envId);
      setVarTargetEnvId(envId);
      return true;
    }

    setEnvironments((prev) =>
      prev.map((env) => {
        if (env.id !== chosenEnvId) return env;
        const exists = env.vars.some((v) => v.key === cleanKey);
        return {
          ...env,
          vars: exists
            ? env.vars.map((v) => (v.key === cleanKey ? { ...v, value: valueStr } : v))
            : [...env.vars, { key: cleanKey, value: valueStr }],
        };
      })
    );
    if (activeEnvId !== chosenEnvId) {
      setActiveEnvId(chosenEnvId);
    }
    return true;
  };

  const handleSaveVarFromPopover = () => {
    if (!varPopover?.name) return;
    if (upsertEnvVariable(varPopover.name, varEditVal, varTargetEnvId)) {
      setToast(`Updated {{${varPopover.name}}}`);
      setTimeout(() => setToast(''), 2000);
      setVarPopover(null);
      setShowAddVarInPop(false);
    }
  };

  const handleAddNewVarFromPopover = () => {
    const cleanKey = varNewKey.trim();
    if (!cleanKey) return;
    if (upsertEnvVariable(cleanKey, varNewVal, varTargetEnvId)) {
      setToast(`Added variable {{${cleanKey}}}`);
      setTimeout(() => setToast(''), 2000);
      setVarNewKey('');
      setVarNewVal('');
      if (varPopover?.mode === 'add') {
        setVarPopover(null);
        setShowAddVarInPop(false);
      } else {
        setShowAddVarInPop(false);
      }
    }
  };

  /* ── build request parts ───────────────────────────── */
  const buildUrl = (tab = at) => {
    const base = interpolate(tab.url).split('?')[0];
    const active = tab.params.filter(p => p.enabled && p.key);
    if (!active.length) return interpolate(tab.url);
    const qs = active.map(p => `${encodeURIComponent(interpolate(p.key))}=${encodeURIComponent(interpolate(p.value))}`).join('&');
    return `${base}?${qs}`;
  };

  const buildHeaders = (tab = at) => {
    const h = {};
    tab.headers.filter(r => r.enabled && r.key).forEach(r => { h[interpolate(r.key)] = interpolate(r.value); });
    if (tab.authType === 'bearer' && tab.bearerToken) h['Authorization'] = `Bearer ${interpolate(tab.bearerToken)}`;
    if (tab.authType === 'basic' && tab.basicUser)
      h['Authorization'] = `Basic ${btoa(`${interpolate(tab.basicUser)}:${interpolate(tab.basicPass)}`)}`;
    return h;
  };

  /* ── code snippet generators ────────────────────────── */
  const CODE_LANGS = ['cURL', 'Python', 'TypeScript', 'Go', 'Java', 'PHP', 'Ruby'];

  const getBodyStr = (tab) => {
    const raw = interpolate(tab.bodyRaw);
    try { return JSON.stringify(JSON.parse(raw), null, 4); } catch { return raw; }
  };

  const generateSnippet = (lang, tab = at) => {
    const u = buildUrl(tab);
    const h = buildHeaders(tab);
    const hasBody = ['POST', 'PUT', 'PATCH'].includes(tab.method) && tab.bodyRaw;
    const body = hasBody ? getBodyStr(tab) : '';
    const hEntries = Object.entries(h);

    switch (lang) {
      case 'cURL': {
        let c = `curl ${u} \\`;
        c += `\n    -X ${tab.method} \\`;
        hEntries.forEach(([k, v]) => { c += `\n    -H "${k}: ${v}" \\`; });
        if (hasBody) { c += `\n    -d '${body}'`; }
        else { c = c.replace(/ \\$/, ''); }
        return c;
      }
      case 'Python': {
        let p = `import requests\n\n`;
        p += `url = "${u}"\n`;
        if (hEntries.length) {
          p += `headers = {\n`;
          hEntries.forEach(([k, v]) => { p += `    "${k}": "${v}",\n`; });
          p += `}\n`;
        }
        if (hasBody) { p += `payload = ${body}\n\n`; }
        else { p += `\n`; }
        p += `response = requests.${tab.method.toLowerCase()}(\n    url`;
        if (hEntries.length) p += `,\n    headers=headers`;
        if (hasBody) p += `,\n    json=payload`;
        p += `\n)\n\nprint(response.status_code)\nprint(response.json())`;
        return p;
      }
      case 'TypeScript': {
        let t = '';
        if (hEntries.length || hasBody) {
          t += `const options: RequestInit = {\n`;
          t += `    method: "${tab.method}",\n`;
          if (hEntries.length) {
            t += `    headers: {\n`;
            hEntries.forEach(([k, v]) => { t += `        "${k}": "${v}",\n`; });
            t += `    },\n`;
          }
          if (hasBody) { t += `    body: JSON.stringify(${body}),\n`; }
          t += `};\n\n`;
        }
        t += `const response = await fetch("${u}"`;
        if (hEntries.length || hasBody) t += `, options`;
        t += `);\nconst data: unknown = await response.json();\nconsole.log(data);`;
        return t;
      }
      case 'Go': {
        let g = `package main\n\nimport (\n    "fmt"\n    "io"\n    "net/http"\n`;
        if (hasBody) g += `    "strings"\n`;
        g += `)\n\nfunc main() {\n`;
        if (hasBody) {
          g += `    payload := strings.NewReader(\`${body}\`)\n`;
          g += `    req, _ := http.NewRequest("${tab.method}", "${u}", payload)\n`;
        } else {
          g += `    req, _ := http.NewRequest("${tab.method}", "${u}", nil)\n`;
        }
        hEntries.forEach(([k, v]) => { g += `    req.Header.Set("${k}", "${v}")\n`; });
        g += `\n    resp, _ := http.DefaultClient.Do(req)\n    defer resp.Body.Close()\n`;
        g += `    body, _ := io.ReadAll(resp.Body)\n    fmt.Println(string(body))\n}`;
        return g;
      }
      case 'Java': {
        let j = `import java.net.http.*;\nimport java.net.URI;\n\n`;
        j += `var client = HttpClient.newHttpClient();\n`;
        j += `var request = HttpRequest.newBuilder()\n`;
        j += `    .uri(URI.create("${u}"))\n`;
        j += `    .method("${tab.method}"`;
        if (hasBody) { j += `, HttpRequest.BodyPublishers.ofString(${JSON.stringify(body)}))\n`; }
        else { j += `, HttpRequest.BodyPublishers.noBody())\n`; }
        hEntries.forEach(([k, v]) => { j += `    .header("${k}", "${v}")\n`; });
        j += `    .build();\n\n`;
        j += `var response = client.send(request, HttpResponse.BodyHandlers.ofString());\nSystem.out.println(response.body());`;
        return j;
      }
      case 'PHP': {
        let p = `<?php\n\n$ch = curl_init();\n`;
        p += `curl_setopt($ch, CURLOPT_URL, "${u}");\n`;
        p += `curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);\n`;
        p += `curl_setopt($ch, CURLOPT_CUSTOMREQUEST, "${tab.method}");\n`;
        if (hEntries.length) {
          p += `curl_setopt($ch, CURLOPT_HTTPHEADER, [\n`;
          hEntries.forEach(([k, v]) => { p += `    "${k}: ${v}",\n`; });
          p += `]);\n`;
        }
        if (hasBody) { p += `curl_setopt($ch, CURLOPT_POSTFIELDS, '${body}');\n`; }
        p += `\n$response = curl_exec($ch);\ncurl_close($ch);\n\necho $response;`;
        return p;
      }
      case 'Ruby': {
        let r = `require "net/http"\nrequire "json"\nrequire "uri"\n\n`;
        r += `uri = URI.parse("${u}")\nhttp = Net::HTTP.new(uri.host, uri.port)\n`;
        r += `http.use_ssl = uri.scheme == "https"\n\n`;
        const rubyMethod = tab.method.charAt(0) + tab.method.slice(1).toLowerCase();
        r += `request = Net::HTTP::${rubyMethod}.new(uri.request_uri)\n`;
        hEntries.forEach(([k, v]) => { r += `request["${k}"] = "${v}"\n`; });
        if (hasBody) { r += `request.body = '${body}'\n`; }
        r += `\nresponse = http.request(request)\nputs response.body`;
        return r;
      }
      default: return '';
    }
  };

  const [codeLang, setCodeLang] = useState('cURL');

  const copySnippet = () => {
    navigator.clipboard.writeText(generateSnippet(codeLang));
    setCopiedCurl(true);
    setToast(`${codeLang} snippet copied to clipboard`);
    setTimeout(() => { setCopiedCurl(false); setToast(''); }, 2500);
  };

  /* ── make request ───────────────────────────────────── */
  const makeRequest = async (tabId = activeId) => {
    const tab = tabs.find(t => t.id === tabId);
    if (!tab?.url) return;

    setTabs(prev => prev.map(t => t.id === tabId ? { ...t, loading: true, response: null } : t));
    const start = Date.now();

    try {
      const finalUrl = buildUrl(tab);
      const h = buildHeaders(tab);
      const allowsBody = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(tab.method);
      let bodyData;

      if (allowsBody && tab.bodyType === 'raw' && tab.bodyRaw) {
        bodyData = interpolate(tab.bodyRaw);
      } else if (allowsBody && tab.bodyType === 'x-www-form-urlencoded') {
        const activeRows = (tab.bodyForm || []).filter(r => r.enabled && r.key);
        const usp = new URLSearchParams();
        activeRows.forEach(r => usp.append(interpolate(r.key), interpolate(r.value)));
        bodyData = usp.toString();
        const hasCt = Object.keys(h).some(k => k.toLowerCase() === 'content-type');
        if (!hasCt) h['Content-Type'] = 'application/x-www-form-urlencoded';
      } else if (allowsBody && tab.bodyType === 'form-data') {
        const activeRows = (tab.bodyForm || []).filter(r => r.enabled && r.key);
        const boundary = `----DevToolboxBoundary${Date.now().toString(16)}`;
        bodyData = activeRows
          .map(r => `--${boundary}\r\nContent-Disposition: form-data; name="${interpolate(r.key)}"\r\n\r\n${interpolate(r.value)}\r\n`)
          .join('') + `--${boundary}--\r\n`;
        // Override Content-Type for multipart boundary
        Object.keys(h).forEach(k => { if (k.toLowerCase() === 'content-type') delete h[k]; });
        h['Content-Type'] = `multipart/form-data; boundary=${boundary}`;
      }

      // Use Electron IPC proxy to bypass CORS, fall back to axios for browser dev
      const useProxy = window.electronAPI?.httpRequest;

      if (useProxy) {
        const res = await window.electronAPI.httpRequest({
          url: finalUrl,
          method: tab.method,
          headers: h,
          body: bodyData || '',
          timeout: 30000,
        });
        const elapsed = Date.now() - start;
        if (res.error) {
          setTabs(prev => prev.map(t => t.id === tabId ? { ...t, loading: false, response: { error: true, message: res.message, status: 'ERR', statusText: 'Network Error', time: elapsed, timestamp: new Date().toISOString() } } : t));
          return;
        }
        // Try to parse JSON response
        let data = res.data;
        let bodyStr = res.data;
        try {
          data = JSON.parse(res.data);
          bodyStr = JSON.stringify(data, null, 2);
        } catch { /* keep as string */ }
        const result = {
          status: res.status, statusText: res.statusText, headers: res.headers,
          data, bodyStr, time: elapsed,
          size: new TextEncoder().encode(bodyStr).length,
          timestamp: new Date().toISOString(), error: false,
        };
        setTabs(prev => prev.map(t => t.id === tabId ? { ...t, loading: false, response: result, respTab: 'body' } : t));
        setHistory(prev => [{ id: Date.now(), method: tab.method, url: finalUrl, status: res.status, time: elapsed, timestamp: result.timestamp }, ...prev.slice(0, 49)]);
      } else {
        // Fallback: axios (works in browser, may hit CORS in Electron)
        let data;
        if (bodyData) try { data = JSON.parse(bodyData); } catch { data = bodyData; }
        const res = await axios({ method: tab.method.toLowerCase(), url: finalUrl, headers: h, data, timeout: 30000, validateStatus: () => true });
        const elapsed = Date.now() - start;
        const bodyStr = typeof res.data === 'string' ? res.data : JSON.stringify(res.data, null, 2);
        const result = {
          status: res.status, statusText: res.statusText, headers: res.headers,
          data: res.data, bodyStr, time: elapsed,
          size: new TextEncoder().encode(bodyStr).length,
          timestamp: new Date().toISOString(), error: false,
        };
        setTabs(prev => prev.map(t => t.id === tabId ? { ...t, loading: false, response: result, respTab: 'body' } : t));
        setHistory(prev => [{ id: Date.now(), method: tab.method, url: finalUrl, status: res.status, time: elapsed, timestamp: result.timestamp }, ...prev.slice(0, 49)]);
      }
    } catch (err) {
      const result = { error: true, message: err.message, status: err.response?.status || 'ERR', statusText: err.response?.statusText || 'Network Error', time: Date.now() - start, timestamp: new Date().toISOString() };
      setTabs(prev => prev.map(t => t.id === tabId ? { ...t, loading: false, response: result } : t));
    }
  };

  /* ── single-request runner for QA Load Tester ──────── */
  const executeSingleRequestForLoadTest = async ({ timeoutMs = 15000 } = {}) => {
    const tab = at;
    if (!tab?.url) {
      return { error: true, status: 0, errorMessage: 'Missing URL', size: 0, body: '' };
    }
    const finalUrl = buildUrl(tab);
    const h = buildHeaders(tab);
    const allowsBody = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(tab.method);
    let bodyData = '';

    if (allowsBody && tab.bodyType === 'raw' && tab.bodyRaw) {
      bodyData = interpolate(tab.bodyRaw);
    } else if (allowsBody && tab.bodyType === 'x-www-form-urlencoded') {
      const activeRows = (tab.bodyForm || []).filter((r) => r.enabled && r.key);
      const usp = new URLSearchParams();
      activeRows.forEach((r) => usp.append(interpolate(r.key), interpolate(r.value)));
      bodyData = usp.toString();
      if (!Object.keys(h).some((k) => k.toLowerCase() === 'content-type')) {
        h['Content-Type'] = 'application/x-www-form-urlencoded';
      }
    } else if (allowsBody && tab.bodyType === 'form-data') {
      const activeRows = (tab.bodyForm || []).filter((r) => r.enabled && r.key);
      const boundary = `----DevToolboxBoundary${Date.now().toString(16)}`;
      bodyData =
        activeRows
          .map((r) => `--${boundary}\r\nContent-Disposition: form-data; name="${interpolate(r.key)}"\r\n\r\n${interpolate(r.value)}\r\n`)
          .join('') + `--${boundary}--\r\n`;
      Object.keys(h).forEach((k) => { if (k.toLowerCase() === 'content-type') delete h[k]; });
      h['Content-Type'] = `multipart/form-data; boundary=${boundary}`;
    }

    const useProxy = window.electronAPI?.httpRequest;
    if (useProxy) {
      const res = await window.electronAPI.httpRequest({
        url: finalUrl,
        method: tab.method,
        headers: h,
        body: bodyData,
        timeout: timeoutMs,
      });
      if (res.error) {
        return { error: true, status: 0, errorMessage: res.message || 'Network Error', size: 0, body: '' };
      }
      const rawBody = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
      return {
        error: false,
        status: res.status,
        size: new TextEncoder().encode(rawBody).length,
        body: rawBody,
      };
    }

    try {
      let data;
      if (bodyData) {
        try { data = JSON.parse(bodyData); } catch { data = bodyData; }
      }
      const res = await axios({
        method: tab.method.toLowerCase(),
        url: finalUrl,
        headers: h,
        data,
        timeout: timeoutMs,
        validateStatus: () => true,
      });
      const rawBody = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
      return {
        error: false,
        status: res.status,
        size: new TextEncoder().encode(rawBody).length,
        body: rawBody,
      };
    } catch (err) {
      return { error: true, status: err.response?.status || 0, errorMessage: err.message || 'Network Error', size: 0, body: '' };
    }
  };

  /* ── 1-click JWT handoff to Decoder ────────────────── */
  const inspectJwtInDecoder = (token, sourceLabel = 'Bearer Token') => {
    if (!token) return;
    const payload = { jwtToken: token, sourceLabel, from: '/api-tester' };
    try {
      sessionStorage.setItem('dev-toolbox-jwt-handoff', JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
    if (navigateRef.current) {
      navigateRef.current('/decoder', { state: payload });
    }
  };

  /* ── collections & saved responses ──────────────────── */
  const loadRequest = (req, colId) => {
    // Check if already open in a tab
    const existing = tabs.find(t => t.requestId === req.id);
    if (existing) { setActiveId(existing.id); return; }
    const cachedResp = getCachedResponse(null, req.id, cacheResponses);
    addTab({
      ...req,
      id: uid(),
      dirty: false,
      collectionId: colId,
      requestId: req.id,
      savedResponses: Array.isArray(req.savedResponses) ? req.savedResponses : [],
      response: cachedResp || null,
      loading: false,
      reqTab: 'params',
      respTab: 'body',
    });
  };

  const openSaveRespModal = () => {
    if (!at.response) return;
    const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setSaveRespName(`${at.response.status} ${at.response.statusText || 'Response'} — ${timeLabel}`);
    setShowSaveRespModal(true);
  };

  const doSaveResponse = () => {
    if (!at.response || !saveRespName.trim()) return;
    const entry = {
      id: uid(),
      name: saveRespName.trim(),
      status: at.response.status,
      statusText: at.response.statusText || '',
      headers: at.response.headers || {},
      bodyStr: at.response.bodyStr || '',
      time: at.response.time || 0,
      size: at.response.size || 0,
      timestamp: at.response.timestamp || new Date().toISOString(),
      error: Boolean(at.response.error),
      message: at.response.message || '',
    };
    const nextSaved = [entry, ...(at.savedResponses || [])];
    upd({ savedResponses: nextSaved });
    if (at.collectionId && at.requestId) {
      setCollections((prev) =>
        prev.map((col) =>
          col.id !== at.collectionId
            ? col
            : updateRequestInCollection(col, at.requestId, (r) => ({
                ...r,
                savedResponses: nextSaved,
              }))
        )
      );
    }
    setShowSaveRespModal(false);
    setSaveRespName('');
    setToast(`Saved response "${entry.name}"`);
    setTimeout(() => setToast(''), 2200);
  };

  const deleteSavedResponse = (savedId) => {
    const nextSaved = (at.savedResponses || []).filter((s) => s.id !== savedId);
    upd({ savedResponses: nextSaved });
    if (at.collectionId && at.requestId) {
      setCollections((prev) =>
        prev.map((col) =>
          col.id !== at.collectionId
            ? col
            : updateRequestInCollection(col, at.requestId, (r) => ({
                ...r,
                savedResponses: nextSaved,
              }))
        )
      );
    }
  };

  const loadSavedResponse = (saved) => {
    upd({
      response: { ...saved, fromSaved: saved.name },
      respTab: 'body',
    });
    setToast(`Loaded saved response "${saved.name}"`);
    setTimeout(() => setToast(''), 2000);
  };

  const clearCurrentResponse = () => {
    clearCachedResponseFor(at.id, at.requestId);
    upd({ response: null });
  };

  const openSaveModal = (presetColId = null, presetFolderId = null) => {
    const cleanColId = typeof presetColId === 'string' ? presetColId : null;
    const cleanFolderId = typeof presetFolderId === 'string' ? presetFolderId : null;
    const targetColId = cleanColId || at.collectionId || collections[0]?.id || '';
    const targetCol = collections.find((c) => c.id === targetColId);
    const existingLoc = at.requestId && targetCol ? findRequestLocation(targetCol, at.requestId) : null;
    const name = existingLoc?.req?.name
      ? existingLoc.req.name
      : at.url
      ? at.url.split('/').pop().split('?')[0] || 'New Request'
      : 'New Request';
    setSaveReqName(cleanColId ? 'New Request' : name);
    setSaveToColId(targetColId);
    setSaveToFolderId(cleanFolderId !== null ? cleanFolderId : existingLoc?.folderId || '');
    setShowSaveModal(true);
  };

  const doSave = () => {
    if (!saveReqName.trim() || !saveToColId) return;
    const snap = { method: at.method, url: at.url, params: at.params, headers: at.headers, bodyType: at.bodyType, bodyRaw: at.bodyRaw, bodyForm: at.bodyForm || [{ key: '', value: '', enabled: true }], rawLang: at.rawLang || 'JSON', authType: at.authType, bearerToken: at.bearerToken, basicUser: at.basicUser, basicPass: at.basicPass, savedResponses: at.savedResponses || [] };
    const targetCol = collections.find((c) => c.id === saveToColId);
    const existingLoc = at.requestId && targetCol ? findRequestLocation(targetCol, at.requestId) : null;
    const reqId = existingLoc ? at.requestId : uid();
    const reqData = { id: reqId, name: saveReqName.trim(), ...snap };

    setCollections((prev) =>
      prev.map((col) =>
        col.id !== saveToColId
          ? col
          : upsertRequestInCollection(col, saveToFolderId || null, reqData)
      )
    );
    setExpandedCols((p) => ({ ...p, [saveToColId]: true }));
    if (saveToFolderId) {
      setExpandedFolders((p) => ({ ...p, [saveToFolderId]: true }));
    }
    setTabs((p) =>
      p.map((t) =>
        t.id === activeId
          ? { ...t, name: saveReqName.trim(), requestId: reqId, collectionId: saveToColId, dirty: false }
          : t
      )
    );
    setShowSaveModal(false);
  };

  const deleteRequest = (colId, reqId) => {
    setCollections((prev) =>
      prev.map((c) => (c.id === colId ? deleteRequestFromCollection(c, reqId) : c))
    );
    setTabs(prev => prev.map(t => t.requestId === reqId ? { ...t, requestId: null, collectionId: null } : t));
  };

  /* ── folder / subfolder CRUD ───────────────────────── */
  const openNewFolderModal = (colId, parentFolderId = null) => {
    setNewFolderName('');
    setNewFolderModal({ colId, parentFolderId });
  };

  const createNewFolder = () => {
    if (!newFolderModal || !newFolderName.trim()) return;
    const { colId, parentFolderId } = newFolderModal;
    const folder = createFolder(newFolderName.trim());
    setCollections((prev) =>
      prev.map((c) => (c.id === colId ? addFolderToCollection(c, parentFolderId, folder) : c))
    );
    setExpandedCols((p) => ({ ...p, [colId]: true }));
    if (parentFolderId) {
      setExpandedFolders((p) => ({ ...p, [parentFolderId]: true, [folder.id]: true }));
    } else {
      setExpandedFolders((p) => ({ ...p, [folder.id]: true }));
    }
    setNewFolderModal(null);
    setNewFolderName('');
  };

  const renameFolder = (colId, folderId, name) => {
    if (!name.trim()) {
      setRenamingFolder(null);
      return;
    }
    setCollections((prev) =>
      prev.map((c) => (c.id === colId ? renameFolderInCollection(c, folderId, name.trim()) : c))
    );
    setRenamingFolder(null);
  };

  const deleteFolder = (colId, folderId) => {
    setCollections((prev) =>
      prev.map((c) => (c.id === colId ? deleteFolderFromCollection(c, folderId) : c))
    );
  };

  /* ── visual workflows CRUD & live execution ────────── */
  const openWorkflowTab = (wf) => {
    if (!wf) return;
    const existing = tabs.find((t) => t.type === 'workflow' && t.workflowId === wf.id);
    if (existing) {
      setActiveId(existing.id);
      return;
    }
    addTab({
      type: 'workflow',
      workflowId: wf.id,
      name: wf.name || 'New Flow',
      method: 'FLOW',
      dirty: false,
    });
  };

  const createAndOpenWorkflow = (wfObj) => {
    const wf = wfObj || createEmptyWorkflow(`Flow ${workflows.length + 1}`);
    setWorkflows((prev) => [wf, ...prev]);
    setSidebarMode('flows');
    openWorkflowTab(wf);
  };

  const updateWorkflowById = (nextWf) => {
    setWorkflows((prev) => prev.map((w) => (w.id === nextWf.id ? nextWf : w)));
    setTabs((prev) =>
      prev.map((t) =>
        t.type === 'workflow' && t.workflowId === nextWf.id ? { ...t, name: nextWf.name } : t
      )
    );
  };

  const deleteWorkflow = (wfId) => {
    setWorkflows((prev) => prev.filter((w) => w.id !== wfId));
    setTabs((prev) => {
      const remaining = prev.filter((t) => !(t.type === 'workflow' && t.workflowId === wfId));
      return remaining.length ? remaining : [newTab()];
    });
  };

  const executeWorkflowHttpRequest = async ({ method, url, headers = {}, body = '' }) => {
    if (!url) {
      return { error: true, status: 0, errorMessage: 'Missing URL', body: '' };
    }
    const useProxy = window.electronAPI?.httpRequest;
    if (useProxy) {
      const res = await window.electronAPI.httpRequest({
        url,
        method: method || 'GET',
        headers,
        body,
        timeout: 20000,
      });
      if (res.error) {
        return { error: true, status: 0, errorMessage: res.message || 'Network Error', body: '' };
      }
      const rawBody = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
      return { error: false, status: res.status, body: rawBody };
    }
    try {
      let data;
      if (body) {
        try { data = JSON.parse(body); } catch { data = body; }
      }
      const res = await axios({
        method: (method || 'GET').toLowerCase(),
        url,
        headers,
        data,
        timeout: 20000,
        validateStatus: () => true,
      });
      const rawBody = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
      return { error: false, status: res.status, body: rawBody };
    } catch (err) {
      return { error: true, status: err.response?.status || 0, errorMessage: err.message || 'Network Error', body: '' };
    }
  };

  const createCollection = () => {
    if (!newColName.trim()) return;
    const col = { id: uid(), name: newColName.trim(), requests: [], folders: [] };
    setCollections(prev => [...prev, col]);
    setExpandedCols(prev => ({ ...prev, [col.id]: true }));
    setSaveToColId(col.id);
    setNewColName('');
    setShowNewColModal(false);
  };

  const renameCollection = (id, name) => {
    if (!name.trim()) return;
    setCollections(prev => prev.map(c => c.id === id ? { ...c, name: name.trim() } : c));
    setRenamingCol(null);
  };

  /* Postman v2.1 export */
  const exportCollection = (col) => {
    const parseUrl = (raw) => {
      try {
        const u = new URL(raw);
        return {
          raw,
          protocol: u.protocol.replace(':', ''),
          host: u.hostname.split('.'),
          path: u.pathname.split('/').filter(Boolean),
          query: [...u.searchParams.entries()].map(([k, v]) => ({ key: k, value: v })),
        };
      } catch { return { raw }; }
    };

    const postman = {
      info: {
        _postman_id: uid(),
        name: col.name,
        schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
        _exporter_id: 'dev-toolbox',
      },
      item: toPostmanItems(col, (req) => {
        const item = {
          name: req.name,
          request: {
            method: req.method,
            header: (req.headers || [])
              .filter(h => h.enabled && h.key)
              .map(h => ({ key: h.key, value: h.value, type: 'text' })),
            url: parseUrl(req.url),
          },
          response: [],
        };

        // Auth
        if (req.authType === 'bearer') {
          item.request.auth = { type: 'bearer', bearer: [{ key: 'token', value: req.bearerToken || '', type: 'string' }] };
        } else if (req.authType === 'basic') {
          item.request.auth = { type: 'basic', basic: [{ key: 'username', value: req.basicUser || '', type: 'string' }, { key: 'password', value: req.basicPass || '', type: 'string' }] };
        }

        // Body
        if (req.bodyType && req.bodyType !== 'none') {
          if (req.bodyType === 'raw') {
            item.request.body = { mode: 'raw', raw: req.bodyRaw || '', options: { raw: { language: (req.rawLang || 'json').toLowerCase() } } };
          } else if (req.bodyType === 'form-data') {
            item.request.body = { mode: 'formdata', formdata: (req.bodyForm || []).filter(p => p.key).map(p => ({ key: p.key, value: p.value, type: 'text' })) };
          } else if (req.bodyType === 'x-www-form-urlencoded') {
            item.request.body = { mode: 'urlencoded', urlencoded: (req.bodyForm || []).filter(p => p.key).map(p => ({ key: p.key, value: p.value, type: 'text' })) };
          }
        }

        return item;
      }),
    };

    const blob = new Blob([JSON.stringify(postman, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${col.name.replace(/\s+/g, '_')}.postman_collection.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setColMenuOpen(null);
  };

  /* ── environments ───────────────────────────────────── */
  const createEnv = () => {
    if (!newEnvName.trim()) return;
    const env = { id: uid(), name: newEnvName.trim(), vars: [] };
    setEnvironments(prev => [...prev, env]);
    setEnvSelId(env.id);
    setNewEnvName('');
  };
  const updateEnvVar = (envId, idx, field, val) =>
    setEnvironments(prev => prev.map(e => e.id !== envId ? e : { ...e, vars: e.vars.map((v, i) => i === idx ? { ...v, [field]: val } : v) }));
  const addEnvVar = (envId) =>
    setEnvironments(prev => prev.map(e => e.id !== envId ? e : { ...e, vars: [...e.vars, { key: '', value: '' }] }));
  const removeEnvVar = (envId, idx) =>
    setEnvironments(prev => prev.map(e => e.id !== envId ? e : { ...e, vars: e.vars.filter((_, i) => i !== idx) }));
  const deleteEnv = (id) => {
    if (id === 'none') return;
    setEnvironments(prev => prev.filter(e => e.id !== id));
    if (envSelId === id) setEnvSelId('none');
    if (activeEnvId === id) setActiveEnvId('none');
  };

  /* ── kv helpers ─────────────────────────────────────── */
  const getRows = (field) => at[field] || [{ key: '', value: '', enabled: true }];
  const addRow = (field) => upd({ [field]: [...getRows(field), { key: '', value: '', enabled: true }] });
  const updateRow = (field, idx, key, val) => upd({ [field]: getRows(field).map((r, i) => i === idx ? { ...r, [key]: val } : r) });
  const removeRow = (field, idx) => upd({ [field]: getRows(field).filter((_, i) => i !== idx) });

  /* ── keyboard shortcuts (Cmd/Ctrl+Enter, Cmd/Ctrl+S, Cmd/Ctrl+T) ── */
  const shortcutRef = useRef({});
  shortcutRef.current = { makeRequest, openSaveModal, addTab, activeId };

  useEffect(() => {
    const onKeyDown = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        shortcutRef.current.makeRequest(shortcutRef.current.activeId);
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        shortcutRef.current.openSaveModal();
      } else if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        shortcutRef.current.addTab();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    if (window.electronAPI?.onMenuNew) {
      window.electronAPI.onMenuNew(() => shortcutRef.current.addTab());
    }
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (window.electronAPI?.removeAllListeners) {
        window.electronAPI.removeAllListeners('menu-new');
      }
    };
  }, []);

  /* ── misc ───────────────────────────────────────────── */
  const getStatusClass = (s) => {
    if (typeof s === 'string') return 'sc-err';
    if (s >= 200 && s < 300) return 'sc-2xx';
    if (s >= 300 && s < 400) return 'sc-3xx';
    if (s >= 400 && s < 500) return 'sc-4xx';
    return 'sc-5xx';
  };
  const fmtSize = (b) => b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`;

  const resolvedUrl = interpolate(at.url);
  const hasVars = at.url !== resolvedUrl;
  const requestVars = extractRequestVars(at);

  const importPreview = (() => {
    if (!importColJson || !importColJson.trim()) return null;
    try {
      const parsed = JSON.parse(importColJson);
      const name = (parsed.info?.name || 'Imported Collection').trim();
      const itemCount = flattenPostmanItems(parsed.item).length;
      const varCount = (parsed.variable || []).length;
      const existingMatch = collections.find(
        (c) => c.name.trim().toLowerCase() === name.toLowerCase()
      );
      return { name, itemCount, varCount, existingMatch };
    } catch {
      return null;
    }
  })();

  // breadcrumb (supports nested folder path)
  const parentCol = at.collectionId ? collections.find(c => c.id === at.collectionId) : null;
  const parentReqLoc = parentCol && at.requestId ? findRequestLocation(parentCol, at.requestId) : null;
  const parentFolderPath = parentReqLoc?.folderPath || [];
  const saveTargetCol = collections.find((c) => c.id === saveToColId) || null;
  const saveTargetFolders = saveTargetCol ? getAllCollectionFolders(saveTargetCol) : [];
  const activeEnvObj = environments.find((e) => e.id === activeEnvId) || environments[0];

  /* Recursive folder / subfolder renderer for Collections sidebar */
  const renderFolderBranch = (col, folder, depth = 0) => {
    const isExpanded = Boolean(expandedFolders[folder.id]);
    const indentPx = 18 + depth * 14;
    const reqIndentPx = indentPx + 18;

    return (
      <div key={folder.id} className="apt-folder-branch">
        <div
          className="apt-folder-row"
          style={{ paddingLeft: indentPx }}
          onClick={() => setExpandedFolders((p) => ({ ...p, [folder.id]: !p[folder.id] }))}
        >
          <span className={`apt-col-arrow ${isExpanded ? 'apt-col-arrow--open' : ''}`}>›</span>
          <svg
            className="apt-folder-ico"
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
          </svg>

          {renamingFolder?.id === folder.id ? (
            <input
              className="apt-col-rename-input"
              value={renamingFolder.name}
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onChange={(e) =>
                setRenamingFolder({ colId: col.id, id: folder.id, name: e.target.value })
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') renameFolder(col.id, folder.id, renamingFolder.name);
                if (e.key === 'Escape') setRenamingFolder(null);
              }}
              onBlur={() => renameFolder(col.id, folder.id, renamingFolder.name)}
            />
          ) : (
            <span className="apt-folder-name" title={folder.name}>{folder.name}</span>
          )}

          <div className="apt-folder-acts">
            <button
              type="button"
              className="apt-col-act apt-col-add"
              title="Add request in this folder"
              onClick={(e) => {
                e.stopPropagation();
                setExpandedCols((p) => ({ ...p, [col.id]: true }));
                setExpandedFolders((p) => ({ ...p, [folder.id]: true }));
                openSaveModal(col.id, folder.id);
              }}
            >
              +
            </button>
            <div className="apt-col-menu-wrap">
              <button
                type="button"
                className="apt-col-act apt-col-dots"
                title="Folder options"
                onClick={(e) => {
                  e.stopPropagation();
                  setFolderMenuOpen((v) => (v === folder.id ? null : folder.id));
                }}
              >
                ···
              </button>
              {folderMenuOpen === folder.id && (
                <div className="apt-col-menu">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      openSaveModal(col.id, folder.id);
                      setFolderMenuOpen(null);
                    }}
                  >
                    + Add Request
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      openNewFolderModal(col.id, folder.id);
                      setFolderMenuOpen(null);
                    }}
                  >
                    📁 Add Subfolder
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      createAndOpenWorkflow(createWorkflowFromCollection(col, folder.id));
                      setFolderMenuOpen(null);
                    }}
                  >
                    ⚡ Create Flow from Folder
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingFolder({ colId: col.id, id: folder.id, name: folder.name });
                      setFolderMenuOpen(null);
                    }}
                  >
                    ✏ Rename
                  </button>
                  <div className="apt-col-menu-divider" />
                  <button
                    className="apt-col-menu-danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteFolder(col.id, folder.id);
                      setFolderMenuOpen(null);
                    }}
                  >
                    ✕ Delete Folder
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {isExpanded && (
          <div className="apt-folder-children">
            {(folder.folders || []).map((sub) => renderFolderBranch(col, sub, depth + 1))}
            {(folder.requests || []).map((req) => (
              <div
                key={req.id}
                className={`apt-req ${tabs.some((t) => t.requestId === req.id && t.id === activeId) ? 'apt-req--active' : ''}`}
                style={{ paddingLeft: reqIndentPx }}
                onClick={() => loadRequest(req, col.id)}
              >
                <span className="apt-req-m" style={{ color: METHOD_COLORS[req.method] }}>
                  {req.method}
                </span>
                <span className="apt-req-n">{req.name}</span>
                <button
                  className="apt-req-del"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteRequest(col.id, req.id);
                  }}
                >
                  ✕
                </button>
              </div>
            ))}
            {(folder.folders || []).length === 0 && (folder.requests || []).length === 0 && (
              <div className="apt-req-none" style={{ paddingLeft: reqIndentPx }}>
                Empty folder — click + to add request
              </div>
            )}
          </div>
        )}
      </div>
    );
  };
  const jsonError =
    at.reqTab === 'body' && at.bodyType === 'raw' && (at.rawLang || 'JSON') === 'JSON'
      ? validateJson(at.bodyRaw)
      : null;
  const responseCookies = at.response?.headers?.['set-cookie']
    ? String(at.response.headers['set-cookie']).split(/,(?=\s*[^;=]+=)/)
    : [];

  // Detect JWT in Bearer auth token (or Authorization header) and in response body/headers
  const resolvedBearerToken = at.authType === 'bearer' ? interpolate(at.bearerToken) : '';
  const authHeaderRow = (at.headers || []).find(
    (h) => h.enabled && h.key.trim().toLowerCase() === 'authorization' && h.value
  );
  const resolvedAuthHeader = authHeaderRow ? interpolate(authHeaderRow.value) : '';
  const bearerJwtMeta = useMemo(() => {
    if (at.authType === 'bearer' && resolvedBearerToken) {
      return parseJwtMeta(resolvedBearerToken);
    }
    if (resolvedAuthHeader) {
      return parseJwtMeta(resolvedAuthHeader);
    }
    return null;
  }, [at.authType, resolvedBearerToken, resolvedAuthHeader]);

  const responseJwts = useMemo(() => {
    if (!at.response || at.response.error) return [];
    return findJwtsInResponse(at.response.bodyStr, at.response.headers);
  }, [at.response]);

  /* ══════════════════════════════════════════════════════
     RENDER
     ══════════════════════════════════════════════════════ */
  return (
    <div className="apt">
      {inRouter && <ApiTesterRouterBridge onNavigateReady={handleNavigateReady} />}

      {/* ═══ COLLECTIONS / WORKFLOWS PANEL ═══ */}
      <aside className="apt-sidebar" style={{ width: sidebarWidth, minWidth: sidebarWidth }}>
        {/* Collections | Flows switcher */}
        <div className="apt-sb-tabs" role="tablist" aria-label="Workspace sidebar mode">
          <button
            type="button"
            role="tab"
            aria-selected={sidebarMode === 'collections'}
            className={`apt-sb-tab ${sidebarMode === 'collections' ? 'active' : ''}`}
            onClick={() => setSidebarMode('collections')}
          >
            Collections
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sidebarMode === 'flows'}
            className={`apt-sb-tab ${sidebarMode === 'flows' ? 'active' : ''}`}
            onClick={() => setSidebarMode('flows')}
          >
            ⚡ Flows{workflows.length > 0 ? ` (${workflows.length})` : ''}
          </button>
        </div>

        <div className="apt-sb-head">
          <span>{sidebarMode === 'collections' ? 'Collections' : 'Workflows'}</span>
          {sidebarMode === 'collections' ? (
            <button className="apt-sb-add" onClick={() => setShowNewColModal(true)} title="New Collection">+</button>
          ) : (
            <button className="apt-sb-add" onClick={() => createAndOpenWorkflow()} title="New Workflow">+</button>
          )}
        </div>

        {/* env selector */}
        <div className="apt-env-row">
          <select className="apt-env-sel" value={activeEnvId} onChange={e => setActiveEnvId(e.target.value)}>
            {environments.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
          <button className="apt-env-btn" onClick={() => { setEnvSelId(activeEnvId); setShowEnvModal(true); }}>⚙</button>
        </div>

        {/* tree or workflows list */}
        {sidebarMode === 'flows' ? (
          <div className="apt-tree">
            {workflows.length === 0 ? (
              <div className="apt-tree-empty">
                <p>No workflows yet</p>
                <button className="apt-tree-cta" onClick={() => createAndOpenWorkflow()}>
                  + New Flow
                </button>
              </div>
            ) : (
              workflows.map((wf) => (
                <div
                  key={wf.id}
                  className={`apt-flow-row ${tabs.some((t) => t.type === 'workflow' && t.workflowId === wf.id && t.id === activeId) ? 'active' : ''}`}
                  onClick={() => openWorkflowTab(wf)}
                >
                  <span className="apt-flow-ico">⚡</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="apt-req-n">{wf.name}</div>
                    <div className="apt-flow-meta">{(wf.nodes || []).length} blocks</div>
                  </div>
                  <button
                    type="button"
                    className="apt-req-del"
                    title="Delete workflow"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteWorkflow(wf.id);
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))
            )}
          </div>
        ) : (
        <div className="apt-tree">
          {collections.length === 0 && (
            <div className="apt-tree-empty">
              <p>No collections</p>
              <button className="apt-tree-cta" onClick={() => setShowNewColModal(true)}>+ New Collection</button>
            </div>
          )}
          {collections.map(col => (
            <div key={col.id} className="apt-col">
              {/* Collection header row */}
              <div className="apt-col-row" onClick={() => setExpandedCols(p => ({ ...p, [col.id]: !p[col.id] }))}>
                <span className={`apt-col-arrow ${expandedCols[col.id] ? 'apt-col-arrow--open' : ''}`}>›</span>

                {/* Inline rename input or name */}
                {renamingCol?.id === col.id ? (
                  <input
                    className="apt-col-rename-input"
                    value={renamingCol.name}
                    autoFocus
                    onClick={e => e.stopPropagation()}
                    onChange={e => setRenamingCol({ id: col.id, name: e.target.value })}
                    onKeyDown={e => {
                      if (e.key === 'Enter') renameCollection(col.id, renamingCol.name);
                      if (e.key === 'Escape') setRenamingCol(null);
                    }}
                    onBlur={() => renameCollection(col.id, renamingCol.name)}
                  />
                ) : (
                  <span className="apt-col-name">{col.name}</span>
                )}

                {/* + add request directly to this collection */}
                <button
                  className="apt-col-act apt-col-add"
                  title="Add new request to collection"
                  onClick={e => {
                    e.stopPropagation();
                    setExpandedCols(p => ({ ...p, [col.id]: true }));
                    openSaveModal(col.id, '');
                  }}
                >+</button>

                {/* ··· context menu */}
                <div className="apt-col-menu-wrap" ref={colMenuOpen === col.id ? colMenuRef : null}>
                  <button
                    className="apt-col-act apt-col-dots"
                    title="More options"
                    onClick={e => { e.stopPropagation(); setColMenuOpen(v => v === col.id ? null : col.id); }}
                  >···</button>
                  {colMenuOpen === col.id && (
                    <div className="apt-col-menu">
                      <button onClick={e => { e.stopPropagation(); openCollectionReadme(col); setColMenuOpen(null); }}>📌 Open README Docs</button>
                      <button onClick={e => { e.stopPropagation(); openNewFolderModal(col.id, null); setColMenuOpen(null); }}>📁 Add Folder</button>
                      <button onClick={e => { e.stopPropagation(); createAndOpenWorkflow(createWorkflowFromCollection(col)); setColMenuOpen(null); }}>⚡ Create Workflow</button>
                      <button onClick={e => { e.stopPropagation(); setRenamingCol({ id: col.id, name: col.name }); setColMenuOpen(null); }}>✏ Rename</button>
                      <button onClick={e => { e.stopPropagation(); exportCollection(col); }}>⬇ Export Collection (JSON)</button>
                      <div className="apt-col-menu-divider" />
                      <button className="apt-col-menu-danger" onClick={e => { e.stopPropagation(); setCollections(p => p.filter(c => c.id !== col.id)); setColMenuOpen(null); }}>✕ Delete collection</button>
                    </div>
                  )}
                </div>
              </div>

              {/* Pinned README + Nested Folders + Direct Root Requests */}
              {expandedCols[col.id] && (
                <div className="apt-col-reqs">
                  <div
                    className={`apt-req apt-req--readme ${tabs.some(t => t.type === 'readme' && t.collectionId === col.id && t.id === activeId) ? 'apt-req--active' : ''}`}
                    onClick={() => openCollectionReadme(col)}
                    title="Pinned collection README — API summary, auth, UAT/Prod URLs & Mermaid workflow"
                  >
                    <span className="apt-req-pin-ico" aria-hidden="true">📌</span>
                    <span className="apt-req-n">README</span>
                    <span className="apt-req-doc-tag">DOCS</span>
                  </div>
                  {(col.folders || []).map((folder) => renderFolderBranch(col, folder, 0))}
                  {(col.requests || []).length === 0 && (col.folders || []).length === 0 && (
                    <div className="apt-req-none">No requests or folders — click + or ···</div>
                  )}
                  {(col.requests || []).map(req => (
                    <div
                      key={req.id}
                      className={`apt-req ${tabs.some(t => t.requestId === req.id && t.id === activeId) ? 'apt-req--active' : ''}`}
                      onClick={() => loadRequest(req, col.id)}
                    >
                      <span className="apt-req-m" style={{ color: METHOD_COLORS[req.method] }}>{req.method}</span>
                      <span className="apt-req-n">{req.name}</span>
                      <button className="apt-req-del" onClick={e => { e.stopPropagation(); deleteRequest(col.id, req.id); }}>✕</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        )}

        {/* Bottom left sidebar footer: Account (Guest default) + Settings */}
        <div className="apt-sb-footer">
          <button
            type="button"
            className="apt-sb-footer-btn"
            onClick={() => openSettings('account')}
            title="Account & Profile Management"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {accountSummary.displayName || 'Guest User'}
            </span>
            <span className="apt-sb-footer-badge">
              {accountSummary.mode === 'github' ? 'GitHub' : 'Guest'}
            </span>
          </button>
          <button
            type="button"
            className="apt-sb-footer-btn"
            onClick={() => openSettings('themes')}
            title="Settings — Themes, Account & Git Sync (⌘,)"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            <span>Settings</span>
          </button>
        </div>
      </aside>

      {/* sidebar resize handle */}
      <div className="apt-sb-resizer" onMouseDown={onSbResizerMouseDown} />

      {/* ═══ MAIN ═══ */}
      <div className="apt-main" ref={mainRef}>

        {/* ── Tab bar ── */}
        <div className="apt-tabbar" ref={tabsRef}>
          <div className="apt-tabbar-scroll">
            {tabs.map(t => (
              <div
                key={t.id}
                className={`apt-tab ${t.id === activeId ? 'apt-tab--active' : ''}`}
                onClick={() => setActiveId(t.id)}
              >
                {t.type === 'readme' ? (
                  <span className="apt-tab-m apt-tab-m--doc">📌 DOC</span>
                ) : t.type === 'workflow' ? (
                  <span className="apt-tab-m apt-tab-m--flow">⚡ FLOW</span>
                ) : (
                  <span className="apt-tab-m" style={{ color: METHOD_COLORS[t.method] || '#888' }}>{t.method}</span>
                )}
                <span className="apt-tab-n">{t.name || 'New Request'}</span>
                {t.dirty && <span className="apt-tab-dot" title="Unsaved changes" />}
                {t.loading && <span className="apt-tab-spin" />}
                <button className="apt-tab-x" onClick={e => closeTab(t.id, e)} title="Close tab">✕</button>
              </div>
            ))}
          </div>
          {/* New tab + dropdown — always visible */}
          <div className="apt-plus-wrap" ref={plusMenuRef}>
            <button
              className="apt-tabbar-add"
              onClick={() => addTab()}
              title="New Request (Ctrl+T)"
            >＋</button>
            <button
              className={`apt-plus-chevron ${plusMenuOpen ? 'apt-plus-chevron--open' : ''}`}
              onClick={() => setPlusMenuOpen(o => !o)}
              title="New Request, Import cURL, New Collection…"
            >▾</button>
            {plusMenuOpen && (
              <div className="apt-plus-menu">
                <button onClick={() => { addTab(); setPlusMenuOpen(false); }}>
                  <span className="apt-plus-icon apt-plus-icon--req" />New Request
                </button>
                <button onClick={() => { setShowImportCurlModal(true); setPlusMenuOpen(false); }}>
                  <span className="apt-plus-icon apt-plus-icon--curl" />Import cURL
                </button>
                <button onClick={() => { duplicateTab(); setPlusMenuOpen(false); }}>
                  <span className="apt-plus-icon apt-plus-icon--dup" />Duplicate Tab
                </button>
                <div className="apt-plus-menu-divider" />
                <button onClick={() => { setShowNewColModal(true); setPlusMenuOpen(false); }}>
                  <span className="apt-plus-icon apt-plus-icon--col" />New Collection
                </button>
                <button onClick={() => { setShowImportColModal(true); setImportColJson(''); setImportColError(''); setImportColFileName(''); setPlusMenuOpen(false); }}>
                  <span className="apt-plus-icon apt-plus-icon--import" />Import Collection
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ── Pinned Collection README, Visual Workflow, OR Request/Response workspace ── */}
        {at.type === 'readme' ? (
          <CollectionReadmeView
            collection={collections.find((c) => c.id === at.collectionId)}
            environments={environments}
            onUpdateReadme={updateCollectionReadme}
            onToast={(msg) => {
              setToast(msg);
              setTimeout(() => setToast(''), 2400);
            }}
          />
        ) : at.type === 'workflow' ? (
          <WorkflowCanvas
            workflow={workflows.find((w) => w.id === at.workflowId)}
            collections={collections}
            activeEnv={activeEnvObj}
            executeRequest={executeWorkflowHttpRequest}
            onChangeWorkflow={updateWorkflowById}
            onToast={(msg) => {
              setToast(msg);
              setTimeout(() => setToast(''), 2600);
            }}
          />
        ) : (
          <>
        {/* ── Breadcrumb + actions ── */}
        <div className="apt-crumb-bar">
          <div className="apt-crumb">
            {parentCol && <><span className="apt-crumb-col">{parentCol.name}</span><span className="apt-crumb-sep"> › </span></>}
            {parentFolderPath.map((fname, idx) => (
              <React.Fragment key={`${fname}-${idx}`}>
                <span className="apt-crumb-col">{fname}</span>
                <span className="apt-crumb-sep"> › </span>
              </React.Fragment>
            ))}
            <span className="apt-crumb-req">{at.name}</span>
          </div>
          <div className="apt-crumb-actions">
            <button className="apt-btn-ghost" onClick={openSaveModal}>💾 Save</button>
            <button className={`apt-btn-ghost ${copiedCurl ? 'apt-btn-ghost--ok' : ''}`} onClick={() => { navigator.clipboard.writeText(generateSnippet('cURL')); setCopiedCurl(true); setTimeout(() => setCopiedCurl(false), 2500); }}>⎘ {copiedCurl ? 'Copied!' : 'Copy cURL'}</button>
            <button className={`apt-btn-ghost ${showHistory ? 'apt-btn-ghost--active' : ''}`} onClick={() => setShowHistory(h => !h)}>
              ⏱ History {history.length > 0 && <span className="apt-badge">{history.length}</span>}
            </button>
          </div>
        </div>

        {/* ── URL bar ── */}
        <div className="apt-url-bar">
          <div className="apt-method-wrap" ref={methodRef}>
            <button className="apt-method-btn" style={{ color: METHOD_COLORS[at.method] }} onClick={() => setMethodOpen(o => !o)}>
              {at.method} <span className="apt-chev">▾</span>
            </button>
            {methodOpen && (
              <div className="apt-method-dd">
                {Object.keys(METHOD_COLORS).map(m => (
                  <div key={m} className={`apt-method-opt ${m === at.method ? 'active' : ''}`}
                    style={{ color: METHOD_COLORS[m] }}
                    onClick={() => { upd({ method: m }); setMethodOpen(false); }}>
                    {m}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="apt-url-wrap">
            <input
              className="apt-url-input"
              placeholder="Enter URL or paste cURL  ·  use {{VARIABLE}} for env vars"
              value={at.url}
              onChange={e => upd({ url: e.target.value, name: e.target.value ? (e.target.value.split('/').pop().split('?')[0] || at.name) : at.name })}
              onPaste={e => {
                const pasted = e.clipboardData?.getData('text')?.trim() || '';
                if (/^curl\s+/i.test(pasted)) {
                  e.preventDefault();
                  const parsed = parseCurlCommand(pasted);
                  const parsedName = parsed.url
                    ? (parsed.url.split('/').filter(Boolean).pop() || at.name)
                    : at.name;
                  upd({ ...parsed, name: parsedName });
                  setToast('Imported cURL command');
                  setTimeout(() => setToast(''), 2500);
                }
              }}
              onKeyDown={e => e.key === 'Enter' && makeRequest()}
            />
            {hasVars && <div className="apt-url-resolved">→ {resolvedUrl}</div>}
          </div>

          <button className="apt-send-btn" onClick={() => makeRequest()} disabled={at.loading || !at.url}>
            {at.loading ? <><span className="apt-btn-spin" /> Sending</> : 'Send'}
          </button>
        </div>

        {/* ── Interactive {{variable}} pills + hover/click editor ── */}
        {(requestVars.length > 0 || varPopover) && (
          <div className="apt-var-bar" ref={varPopoverRef}>
            <span className="apt-var-bar-label">Variables:</span>
            <div className="apt-var-chips">
              {requestVars.map((varName) => {
                const val = getEnvVarValue(varName);
                const isDefined = val !== undefined && val !== '';
                const isOpen = varPopover?.name === varName && varPopover?.mode === 'edit';
                return (
                  <button
                    key={varName}
                    type="button"
                    className={`apt-var-chip ${isDefined ? 'apt-var-chip--set' : 'apt-var-chip--missing'} ${isOpen ? 'apt-var-chip--open' : ''}`}
                    onMouseEnter={() => openVarPopover(varName, { mode: 'edit', pinned: false })}
                    onMouseLeave={scheduleCloseVarPopover}
                    onClick={() => openVarPopover(varName, { mode: 'edit', pinned: true })}
                    title={isDefined ? `${varName} = ${val} (click or hover to edit)` : `${varName} is not set (click to add value)`}
                  >
                    <span className="apt-var-chip-name">{`{{${varName}}}`}</span>
                    {isDefined ? (
                      <span className="apt-var-chip-val">{val}</span>
                    ) : (
                      <span className="apt-var-chip-unset">unset</span>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                className={`apt-var-add-btn ${varPopover?.mode === 'add' ? 'active' : ''}`}
                onClick={() => openVarPopover('', { mode: 'add', pinned: true })}
                title="Add a new environment variable"
              >
                + Add Variable
              </button>
            </div>

            {varPopover && (
              <div
                className="apt-var-popover"
                role="dialog"
                aria-label={varPopover.mode === 'add' ? 'Add Environment Variable' : `Edit variable ${varPopover.name}`}
                onMouseEnter={cancelCloseVarPopover}
                onMouseLeave={scheduleCloseVarPopover}
              >
                <div className="apt-var-pop-head">
                  <span className="apt-var-pop-title">
                    {varPopover.mode === 'add' ? 'New Variable' : `{{${varPopover.name}}}`}
                  </span>
                  <div className="apt-var-pop-head-right">
                    <select
                      aria-label="Target environment"
                      className="apt-var-env-sel"
                      value={varTargetEnvId}
                      onChange={(e) => {
                        const nextEnvId = e.target.value;
                        setVarTargetEnvId(nextEnvId);
                        if (varPopover.name) {
                          const targetEnv = environments.find((env) => env.id === nextEnvId);
                          const existing = targetEnv?.vars.find((v) => v.key === varPopover.name);
                          setVarEditVal(existing ? existing.value : '');
                        }
                      }}
                    >
                      {environments
                        .filter((e) => e.id !== 'none')
                        .map((e) => (
                          <option key={e.id} value={e.id}>{e.name}</option>
                        ))}
                      <option value="__new__">+ Create Default Env</option>
                    </select>
                    <button
                      type="button"
                      className="apt-var-pop-close"
                      onClick={() => { setVarPopover(null); setShowAddVarInPop(false); }}
                      aria-label="Close variable editor"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {varPopover.mode === 'edit' && (
                  <div className="apt-var-pop-body">
                    <label className="apt-var-pop-label" htmlFor="apt-var-edit-input">
                      Value for <code>{varPopover.name}</code>
                    </label>
                    <div className="apt-var-pop-row">
                      <input
                        id="apt-var-edit-input"
                        className="apt-field apt-field--mono"
                        placeholder={`Enter value for ${varPopover.name}...`}
                        value={varEditVal}
                        onFocus={() => setVarPopover((p) => (p ? { ...p, pinned: true } : p))}
                        onChange={(e) => setVarEditVal(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveVarFromPopover();
                          if (e.key === 'Escape') { setVarPopover(null); setShowAddVarInPop(false); }
                        }}
                      />
                      <button
                        type="button"
                        className="apt-var-save-btn"
                        onClick={handleSaveVarFromPopover}
                      >
                        Save
                      </button>
                    </div>

                    <div className="apt-var-pop-footer">
                      <button
                        type="button"
                        className="apt-var-link-btn"
                        onClick={() => {
                          setVarPopover((p) => (p ? { ...p, pinned: true } : p));
                          setShowAddVarInPop((s) => !s);
                        }}
                      >
                        {showAddVarInPop ? '− Hide new variable' : '+ Add new variable'}
                      </button>
                      <button
                        type="button"
                        className="apt-var-link-btn"
                        onClick={() => {
                          setVarPopover(null);
                          setEnvSelId(activeEnvId);
                          setShowEnvModal(true);
                        }}
                      >
                        Manage All ⚙
                      </button>
                    </div>
                  </div>
                )}

                {(showAddVarInPop || varPopover.mode === 'add') && (
                  <div className="apt-var-pop-add">
                    <div className="apt-var-pop-label">Add New Variable</div>
                    <div className="apt-var-pop-add-grid">
                      <input
                        aria-label="New variable name"
                        className="apt-field apt-field--mono"
                        placeholder="variable_name"
                        value={varNewKey}
                        autoFocus={varPopover.mode === 'add'}
                        onFocus={() => setVarPopover((p) => (p ? { ...p, pinned: true } : p))}
                        onChange={(e) => setVarNewKey(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAddNewVarFromPopover();
                          if (e.key === 'Escape') { setVarPopover(null); setShowAddVarInPop(false); }
                        }}
                      />
                      <input
                        aria-label="New variable value"
                        className="apt-field apt-field--mono"
                        placeholder="value"
                        value={varNewVal}
                        onFocus={() => setVarPopover((p) => (p ? { ...p, pinned: true } : p))}
                        onChange={(e) => setVarNewVal(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAddNewVarFromPopover();
                          if (e.key === 'Escape') { setVarPopover(null); setShowAddVarInPop(false); }
                        }}
                      />
                      <button
                        type="button"
                        className="apt-var-save-btn"
                        disabled={!varNewKey.trim()}
                        onClick={handleAddNewVarFromPopover}
                      >
                        Add
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Request config tabs ── */}
        <div className="apt-req-section" style={{ height: reqHeight }}>
          <div className="apt-req-tabs">
            <div className="apt-req-tabs-left">
              {['params', 'authorization', 'headers', 'body'].map(t => {
                const badges = { params: at.params.filter(p => p.enabled && p.key).length, headers: at.headers.filter(h => h.enabled && h.key).length };
                return (
                  <button key={t} className={`apt-rtab ${at.reqTab === t ? 'active' : ''}`} onClick={() => upd({ reqTab: t })}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                    {badges[t] > 0 && <span className="apt-rtab-badge">{badges[t]}</span>}
                    {t === 'authorization' && at.authType !== 'none' && <span className="apt-rtab-dot" />}
                    {t === 'authorization' && bearerJwtMeta && (
                      <span
                        className={`apt-jwt-mini ${bearerJwtMeta.isExpired ? 'apt-jwt-mini--exp' : 'apt-jwt-mini--ok'}`}
                        title={bearerJwtMeta.expiresInText || 'Valid JWT'}
                      >
                        JWT
                      </span>
                    )}
                    {t === 'body' && at.bodyType !== 'none' && at.bodyRaw && <span className="apt-rtab-dot apt-rtab-dot--orange" />}
                  </button>
                );
              })}
            </div>
            <div className="apt-req-tabs-right">
              <button
                className={`apt-rtab ${at.reqTab === 'cookies' ? 'active' : 'apt-rtab--dim'}`}
                onClick={() => upd({ reqTab: 'cookies' })}
              >
                Cookies
                {responseCookies.length > 0 && (
                  <span className="apt-rtab-badge">{responseCookies.length}</span>
                )}
              </button>
            </div>
          </div>

          <div className="apt-req-body">
            {/* Params */}
            {at.reqTab === 'params' && (
              <KVTable
                rows={at.params}
                onAdd={() => addRow('params')}
                onUpdate={(i, f, v) => updateRow('params', i, f, v)}
                onRemove={i => removeRow('params', i)}
                kPlaceholder="param key" vPlaceholder="value"
              />
            )}

            {/* Authorization */}
            {at.reqTab === 'authorization' && (
              <div className="apt-auth">
                <div className="apt-auth-row">
                  <label>Auth Type</label>
                  <select value={at.authType} onChange={e => upd({ authType: e.target.value })}>
                    <option value="none">No Auth</option>
                    <option value="bearer">Bearer Token</option>
                    <option value="basic">Basic Auth</option>
                  </select>
                </div>
                {at.authType === 'bearer' && (
                  <div className="apt-auth-fields">
                    <label>Token</label>
                    <input className="apt-field" placeholder="Bearer token or {{TOKEN}}" value={at.bearerToken} onChange={e => upd({ bearerToken: e.target.value })} />
                    {bearerJwtMeta && (
                      <div className={`apt-jwt-bar ${bearerJwtMeta.isExpired ? 'apt-jwt-bar--exp' : 'apt-jwt-bar--ok'}`}>
                        <div className="apt-jwt-bar-info">
                          <span className="apt-jwt-pill">JWT · {bearerJwtMeta.alg}</span>
                          {bearerJwtMeta.expiresInText && (
                            <span className={`apt-jwt-exp ${bearerJwtMeta.isExpired ? 'exp' : 'ok'}`}>
                              {bearerJwtMeta.isExpired ? '⚠ ' : '● '}
                              {bearerJwtMeta.expiresInText}
                            </span>
                          )}
                          {bearerJwtMeta.subject && (
                            <span className="apt-jwt-sub" title={bearerJwtMeta.subject}>
                              sub: {bearerJwtMeta.subject}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="apt-jwt-inspect-btn"
                          onClick={() => inspectJwtInDecoder(bearerJwtMeta.token, 'Bearer Token')}
                        >
                          Inspect in Decoder →
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {at.authType === 'basic' && (
                  <div className="apt-auth-fields">
                    <label>Username</label>
                    <input className="apt-field" placeholder="Username or {{USERNAME}}" value={at.basicUser} onChange={e => upd({ basicUser: e.target.value })} />
                    <label>Password</label>
                    <input className="apt-field" type="password" placeholder="Password or {{PASSWORD}}" value={at.basicPass} onChange={e => upd({ basicPass: e.target.value })} />
                  </div>
                )}
                {at.authType === 'none' && <p className="apt-hint">Select an auth type above. Credentials are injected into the request headers automatically.</p>}
              </div>
            )}

            {/* Headers */}
            {at.reqTab === 'headers' && (
              <KVTable
                rows={at.headers}
                onAdd={() => addRow('headers')}
                onUpdate={(i, f, v) => updateRow('headers', i, f, v)}
                onRemove={i => removeRow('headers', i)}
                kPlaceholder="Header name" vPlaceholder="value"
                keySuggestions={COMMON_HEADERS}
              />
            )}

            {/* Body */}
            {at.reqTab === 'body' && (
              <div className="apt-body">
                <div className="apt-body-types">
                  {['none', 'form-data', 'x-www-form-urlencoded', 'raw', 'binary', 'GraphQL'].map(bt => (
                    <label key={bt} className="apt-body-opt">
                      <input type="radio" name={`bt-${at.id}`} checked={at.bodyType === bt} onChange={() => upd({ bodyType: bt })} />
                      {bt}
                    </label>
                  ))}
                  {at.bodyType === 'raw' && (
                    <select className="apt-raw-lang" value={at.rawLang || 'JSON'} onChange={e => upd({ rawLang: e.target.value })}>
                      {['JSON', 'Text', 'XML', 'HTML', 'JavaScript'].map(l => <option key={l}>{l}</option>)}
                    </select>
                  )}
                  {at.bodyType === 'raw' && (
                    <div className="apt-body-btns">
                      <button className="apt-body-btn" onClick={() => upd({ bodyRaw: beautifyJson(at.bodyRaw) })}>Beautify</button>
                      <button
                        className="apt-body-btn"
                        onClick={() => {
                          navigator.clipboard.writeText(at.bodyRaw);
                          setToast('Request body copied to clipboard');
                          setTimeout(() => setToast(''), 2500);
                        }}
                        title="Copy request body"
                      >⎘ Copy</button>
                      {jsonError && <button className="apt-body-btn apt-body-btn--fix" onClick={() => upd({ bodyRaw: tryFixJson(at.bodyRaw) })}>Auto-fix</button>}
                    </div>
                  )}
                </div>

                {at.bodyType === 'none' && (
                  <div className="apt-body-none">This request does not have a body</div>
                )}
                {at.bodyType === 'raw' && (
                  <>
                    <div className={`apt-editor-wrap ${jsonError ? 'apt-editor-wrap--err' : ''}`}>
                      <CodeMirror
                        value={at.bodyRaw}
                        height="100%"
                        extensions={(at.rawLang || 'JSON') === 'JSON' ? [json()] : []}
                        theme={oneDark}
                        onChange={val => upd({ bodyRaw: val })}
                        placeholder="Request body..."
                      />
                    </div>
                    {jsonError && (
                      <div className="apt-json-err"><span>⚠</span>{jsonError}</div>
                    )}
                  </>
                )}
                {(at.bodyType === 'form-data' || at.bodyType === 'x-www-form-urlencoded') && (
                  <KVTable
                    rows={at.bodyForm || [{ key: '', value: '', enabled: true }]}
                    onAdd={() => addRow('bodyForm')}
                    onUpdate={(i, f, v) => updateRow('bodyForm', i, f, v)}
                    onRemove={i => removeRow('bodyForm', i)}
                    kPlaceholder="field key" vPlaceholder="value"
                  />
                )}
                {(at.bodyType === 'binary' || at.bodyType === 'GraphQL') && (
                  <div className="apt-body-none">{at.bodyType === 'binary' ? 'Select a file to upload' : 'GraphQL support coming soon'}</div>
                )}
              </div>
            )}

            {/* Cookies */}
            {at.reqTab === 'cookies' && (
              <div className="apt-auth">
                {responseCookies.length === 0 ? (
                  <p className="apt-hint">
                    No cookies received yet. Send a request that returns a <code>Set-Cookie</code> header, or add a <code>Cookie</code> header in the Headers tab.
                  </p>
                ) : (
                  <div className="apt-resp-hdrs">
                    {responseCookies.map((cookie, idx) => (
                      <div key={idx} className="apt-resp-hdr-row">
                        <span className="apt-hdr-k">Cookie #{idx + 1}</span>
                        <span className="apt-hdr-v">{cookie.trim()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ── Drag handle ── */}
        <div className="apt-resizer" onMouseDown={onResizerMouseDown} title="Drag to resize" />

        {/* ── Response section ── */}
        <div className="apt-resp-section">
          <div className="apt-resp-bar">
            <div className="apt-req-tabs">
              <div className="apt-req-tabs-left">
                {['body', 'headers', 'code', 'saved', 'diff', 'loadtest'].map(t => (
                  <button key={t} className={`apt-rtab ${at.respTab === t ? 'active' : ''}`} onClick={() => upd({ respTab: t })}>
                    {t === 'code'
                      ? 'Code Snippet'
                      : t === 'saved'
                      ? 'Saved'
                      : t === 'diff'
                      ? 'Diff'
                      : t === 'loadtest'
                      ? '⚡ Load Test'
                      : t.charAt(0).toUpperCase() + t.slice(1)}
                    {t === 'saved' && (at.savedResponses?.length || 0) > 0 && (
                      <span className="apt-rtab-badge">{at.savedResponses.length}</span>
                    )}
                    {t === 'body' && responseJwts.length > 0 && (
                      <span className="apt-jwt-mini apt-jwt-mini--ok" title={`${responseJwts.length} JWT(s) detected in response`}>
                        JWT
                      </span>
                    )}
                  </button>
                ))}
              </div>
              <div className="apt-resp-meta">
                <button
                  type="button"
                  className={`apt-cache-toggle ${cacheResponses ? 'apt-cache-toggle--on' : ''}`}
                  onClick={() => {
                    const next = !cacheResponses;
                    setCacheResponses(next);
                    setToast(next ? 'Response caching enabled' : 'Response caching disabled');
                    setTimeout(() => setToast(''), 2000);
                  }}
                  title="Auto-cache responses across tabs and app restarts"
                >
                  {cacheResponses ? '● Cache On' : '○ Cache Off'}
                </button>
                {at.response && !at.response.error && (
                  <>
                    <span className={`apt-status ${getStatusClass(at.response.status)}`}>{at.response.status} {at.response.statusText}</span>
                    <span className="apt-pill">{at.response.time} ms</span>
                    <span className="apt-pill">{fmtSize(at.response.size)}</span>
                    <button
                      type="button"
                      className="apt-copy-btn"
                      onClick={openSaveRespModal}
                      title="Save a named snapshot of this response"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className={`apt-copy-btn ${copiedResp ? 'apt-copy-btn--ok' : ''}`}
                      onClick={() => {
                        navigator.clipboard.writeText(at.response.bodyStr);
                        setCopiedResp(true);
                        setToast('Response copied to clipboard');
                        setTimeout(() => { setCopiedResp(false); setToast(''); }, 2500);
                      }}
                    >{copiedResp ? '✓ Copied' : 'Copy'}</button>
                    <button
                      type="button"
                      className="apt-resp-clear-btn"
                      onClick={clearCurrentResponse}
                      title="Clear cached response"
                    >
                      ✕
                    </button>
                  </>
                )}
                {at.response?.error && (
                  <>
                    <span className={`apt-status sc-err`}>{at.response.status} {at.response.statusText}</span>
                    <button
                      type="button"
                      className="apt-resp-clear-btn"
                      onClick={clearCurrentResponse}
                      title="Clear response"
                    >
                      ✕
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="apt-resp-body">
            {at.respTab !== 'code' && at.respTab !== 'saved' && at.respTab !== 'diff' && at.respTab !== 'loadtest' && at.loading && (
              <div className="apt-resp-empty"><div className="apt-spinner" /><p>Sending request…</p></div>
            )}
            {at.respTab !== 'code' && at.respTab !== 'saved' && at.respTab !== 'diff' && at.respTab !== 'loadtest' && !at.loading && !at.response && (
              <div className="apt-resp-empty">
                <p>Send request to get a response</p>
                <span className="apt-shortcut">⌘ ↵</span>
              </div>
            )}
            {/* Saved responses tab */}
            {at.respTab === 'saved' && (
              <div className="apt-saved-list">
                {(at.savedResponses || []).length === 0 ? (
                  <div className="apt-resp-empty">
                    <p>No saved responses yet</p>
                    <span className="apt-hint">Send a request and click &ldquo;Save&rdquo; in the response bar to bookmark snapshots.</span>
                  </div>
                ) : (
                  (at.savedResponses || []).map((saved) => (
                    <div key={saved.id} className="apt-saved-item">
                      <div className="apt-saved-item-main">
                        <div className="apt-saved-item-top">
                          <span className={`apt-status ${getStatusClass(saved.status)}`}>
                            {saved.status} {saved.statusText}
                          </span>
                          <span className="apt-saved-name">{saved.name}</span>
                          <span className="apt-pill">{saved.time} ms</span>
                          <span className="apt-pill">{fmtSize(saved.size)}</span>
                        </div>
                        <div className="apt-saved-preview">
                          {(saved.bodyStr || '').slice(0, 180)}
                        </div>
                      </div>
                      <div className="apt-saved-actions">
                        <button
                          type="button"
                          className="apt-copy-btn"
                          onClick={() => {
                            setDiffBaselineId(saved.id);
                            upd({ respTab: 'diff' });
                          }}
                          title="Compare current response against this saved snapshot"
                        >
                          Compare
                        </button>
                        <button
                          type="button"
                          className="apt-copy-btn"
                          onClick={() => loadSavedResponse(saved)}
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          className="apt-copy-btn"
                          onClick={() => {
                            navigator.clipboard.writeText(saved.bodyStr || '');
                            setToast('Saved response copied');
                            setTimeout(() => setToast(''), 2000);
                          }}
                        >
                          Copy
                        </button>
                        <button
                          type="button"
                          className="apt-resp-clear-btn"
                          onClick={() => deleteSavedResponse(saved.id)}
                          title="Delete saved response"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
            {/* Code snippet — always available regardless of response */}
            {at.respTab === 'code' && (
              <div className="apt-curl-prev">
                <div className="apt-curl-header">
                  <div className="apt-code-tabs">
                    {CODE_LANGS.map(l => (
                      <button key={l} className={`apt-code-tab ${codeLang === l ? 'apt-code-tab--active' : ''}`} onClick={() => setCodeLang(l)}>
                        {l}
                      </button>
                    ))}
                  </div>
                  <button className={`apt-curl-copy-icon ${copiedCurl ? 'apt-curl-copy-icon--ok' : ''}`} onClick={copySnippet} title="Copy to clipboard">
                    {copiedCurl ? (
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 8.5L6.5 12L13 4" stroke="#49cc90" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    ) : (
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><rect x="5" y="5" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.5"/><path d="M3 11V3a1.5 1.5 0 011.5-1.5H11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
                    )}
                  </button>
                </div>
                <SyntaxPre code={generateSnippet(codeLang)} lang={codeLang} />
              </div>
            )}
            {/* Response Diff — compare current response vs Saved Response snapshot */}
            {at.respTab === 'diff' && (
              <ResponseDiffView
                method={at.method}
                url={resolvedUrl || at.url}
                currentResponse={at.response}
                savedResponses={at.savedResponses || []}
                initialBaselineId={diffBaselineId}
                onSaveCurrent={openSaveRespModal}
                onCopyToast={(msg) => {
                  setToast(msg);
                  setTimeout(() => setToast(''), 2400);
                }}
              />
            )}
            {/* QA & Product Load Test Runner */}
            {at.respTab === 'loadtest' && (
              <LoadTestPanel
                method={at.method}
                url={resolvedUrl || at.url}
                requestName={at.name}
                executeSingleRequest={executeSingleRequestForLoadTest}
                onToast={(msg) => {
                  setToast(msg);
                  setTimeout(() => setToast(''), 2800);
                }}
              />
            )}
            {at.respTab !== 'code' && at.respTab !== 'saved' && at.respTab !== 'diff' && at.respTab !== 'loadtest' && !at.loading && at.response && (
              <>
                {at.respTab === 'body' && (
                  at.response.error
                    ? <div className="apt-err-msg">{at.response.message}</div>
                    : (
                      <div className="apt-resp-body-wrap">
                        {responseJwts.length > 0 && (
                          <div className="apt-jwt-resp-strip" aria-label="Detected JWT tokens">
                            <span className="apt-jwt-strip-lbl">JWT Detected:</span>
                            {responseJwts.map((jwt, idx) => (
                              <div
                                key={`${jwt.source}-${idx}`}
                                className={`apt-jwt-chip ${jwt.isExpired ? 'apt-jwt-chip--exp' : 'apt-jwt-chip--ok'}`}
                              >
                                <span className="apt-jwt-chip-src">{jwt.source}</span>
                                <span className="apt-jwt-chip-alg">{jwt.alg}</span>
                                {jwt.expiresInText && (
                                  <span className="apt-jwt-chip-exp">
                                    {jwt.isExpired ? 'Expired' : jwt.expiresInText}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  className="apt-jwt-inspect-btn apt-jwt-inspect-btn--sm"
                                  onClick={() => inspectJwtInDecoder(jwt.token, jwt.source)}
                                >
                                  Inspect in Decoder →
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="apt-resp-cm-wrap">
                          <CodeMirror value={at.response.bodyStr} height="100%" extensions={[json()]} theme={oneDark} editable={false} />
                        </div>
                      </div>
                    )
                )}
                {at.respTab === 'headers' && !at.response.error && (
                  <div className="apt-resp-hdrs">
                    {Object.entries(at.response.headers || {}).map(([k, v]) => (
                      <div key={k} className="apt-resp-hdr-row">
                        <span className="apt-hdr-k">{k}</span>
                        <span className="apt-hdr-v">{String(v)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
          </>
        )}
      </div>

      {/* ═══ HISTORY PANEL ═══ */}
      {showHistory && (
        <>
          <div
            className="apt-sb-resizer"
            onMouseDown={onHistResizerMouseDown}
            title="Drag to resize history panel"
          />
          <div className="apt-history" style={{ width: historyWidth, minWidth: historyWidth }}>
            <div className="apt-history-head">
              <span>History</span>
              <div style={{ display: 'flex', gap: 8 }}>
                {history.length > 0 && <button onClick={() => setHistory([])}>Clear</button>}
                <button className="apt-history-close" onClick={() => setShowHistory(false)}>✕</button>
              </div>
            </div>
            {history.length === 0 && <p className="apt-history-empty">No history yet</p>}
            {history.map(item => (
              <div key={item.id} className="apt-hist-item"
                onClick={() => { addTab({ method: item.method, url: item.url, name: item.url.split('/').pop().split('?')[0] || 'Request' }); setShowHistory(false); }}>
                <span style={{ color: METHOD_COLORS[item.method] || '#888', fontWeight: 700, fontSize: 10 }}>{item.method}</span>
                <span className="apt-hist-url" title={item.url}>{item.url}</span>
                <span className={`apt-status ${getStatusClass(item.status)}`} style={{ fontSize: 10 }}>{item.status}</span>
                <span style={{ color: '#64748b', fontSize: 10 }}>{item.time}ms</span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* ═══ MODALS ═══ */}
      {showSaveModal && (
        <Modal title="Save Request" onClose={() => setShowSaveModal(false)}>
          <Field label="Request Name">
            <input className="apt-field" value={saveReqName} onChange={e => setSaveReqName(e.target.value)} placeholder="e.g. Get User" autoFocus />
          </Field>
          <Field label="Collection">
            {collections.length === 0
              ? <div className="apt-hint" style={{ textAlign: 'center' }}><p>No collections yet.</p><button className="apt-body-btn" onClick={() => { setShowSaveModal(false); setShowNewColModal(true); }}>+ Create Collection</button></div>
              : (
                <select
                  aria-label="Target collection"
                  className="apt-field"
                  value={saveToColId}
                  onChange={e => { setSaveToColId(e.target.value); setSaveToFolderId(''); }}
                >
                  {collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
          </Field>
          {saveTargetCol && (
            <Field label="Folder (Optional)">
              <select
                aria-label="Target folder"
                className="apt-field"
                value={saveToFolderId}
                onChange={(e) => setSaveToFolderId(e.target.value)}
              >
                <option value="">Collection Root (Direct)</option>
                {saveTargetFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {'  '.repeat(f.depth)}📁 {f.pathLabel}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="apt-modal-actions">
            <button className="apt-send-btn" onClick={doSave} disabled={!saveReqName.trim() || !saveToColId}>Save</button>
            <button className="apt-btn-ghost" onClick={() => setShowSaveModal(false)}>Cancel</button>
          </div>
        </Modal>
      )}

      {newFolderModal && (
        <Modal
          title={newFolderModal.parentFolderId ? 'New Subfolder' : 'New Folder'}
          onClose={() => { setNewFolderModal(null); setNewFolderName(''); }}
        >
          <Field label="Folder Name">
            <input
              className="apt-field"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="e.g. OAuth 2.0 Authorization Code Flow"
              autoFocus
              onKeyDown={(e) => e.key === 'Enter' && createNewFolder()}
            />
          </Field>
          <div className="apt-modal-actions">
            <button className="apt-send-btn" onClick={createNewFolder} disabled={!newFolderName.trim()}>Create Folder</button>
            <button className="apt-btn-ghost" onClick={() => { setNewFolderModal(null); setNewFolderName(''); }}>Cancel</button>
          </div>
        </Modal>
      )}

      {showNewColModal && (
        <Modal title="New Collection" onClose={() => setShowNewColModal(false)}>
          <Field label="Name">
            <input className="apt-field" value={newColName} onChange={e => setNewColName(e.target.value)}
              placeholder="e.g. Regency API" autoFocus onKeyDown={e => e.key === 'Enter' && createCollection()} />
          </Field>
          <div className="apt-modal-actions">
            <button className="apt-send-btn" onClick={createCollection} disabled={!newColName.trim()}>Create</button>
            <button className="apt-btn-ghost" onClick={() => setShowNewColModal(false)}>Cancel</button>
          </div>
        </Modal>
      )}

      {showImportCurlModal && (
        <Modal title="Import cURL" onClose={() => { setShowImportCurlModal(false); setImportCurlText(''); }}>
          <p className="apt-hint" style={{ margin: '0 0 4px' }}>Paste a cURL command below. Headers, auth, body, and query params will be parsed automatically.</p>
          <textarea
            className="apt-curl-textarea"
            rows={8}
            placeholder={`curl --location --request POST 'https://api.example.com/endpoint' \\\n--header 'Authorization: Bearer token123' \\\n--header 'Content-Type: application/json' \\\n--data '{"key": "value"}'`}
            value={importCurlText}
            onChange={e => setImportCurlText(e.target.value)}
            autoFocus
            onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) doImportCurl(); }}
          />
          <div className="apt-modal-actions">
            <span className="apt-hint" style={{ flex: 1, fontSize: 10 }}>⌘↵ to import</span>
            <button className="apt-send-btn" style={{ borderRadius: 4 }} onClick={doImportCurl} disabled={!importCurlText.trim()}>Import</button>
            <button className="apt-btn-ghost" onClick={() => { setShowImportCurlModal(false); setImportCurlText(''); }}>Cancel</button>
          </div>
        </Modal>
      )}

      {showSaveRespModal && (
        <Modal title="Save Response Snapshot" onClose={() => setShowSaveRespModal(false)}>
          <Field label="Response Label">
            <input
              className="apt-field"
              value={saveRespName}
              onChange={(e) => setSaveRespName(e.target.value)}
              placeholder="e.g. 200 OK — Valid Token"
              autoFocus
              onKeyDown={(e) => e.key === 'Enter' && doSaveResponse()}
            />
          </Field>
          <p className="apt-hint" style={{ margin: '0 0 8px' }}>
            Saved responses stay attached to this tab (and its collection request) under the <strong>Saved</strong> response tab.
          </p>
          <div className="apt-modal-actions">
            <button className="apt-send-btn" onClick={doSaveResponse} disabled={!saveRespName.trim()}>
              Save Response
            </button>
            <button className="apt-btn-ghost" onClick={() => setShowSaveRespModal(false)}>Cancel</button>
          </div>
        </Modal>
      )}

      {showImportColModal && (
        <Modal title="Import Postman Collection" onClose={() => { setShowImportColModal(false); setImportColJson(''); setImportColError(''); setImportColFileName(''); setImportColCustomName(''); }} wide>
          <p className="apt-hint" style={{ margin: 0 }}>
            Import a Postman v2.1 collection (.json). Drag & drop, select a file, or paste the JSON directly.
          </p>

          {/* Drop zone / file picker */}
          <div
            className={`apt-import-dropzone ${importColDragging ? 'apt-import-dropzone--active' : ''} ${importColFileName ? 'apt-import-dropzone--loaded' : ''}`}
            onDragOver={e => { e.preventDefault(); setImportColDragging(true); }}
            onDragLeave={() => setImportColDragging(false)}
            onDrop={e => {
              e.preventDefault();
              setImportColDragging(false);
              const file = e.dataTransfer.files[0];
              handleImportFile(file);
            }}
            onClick={() => !importColFileName && importFileRef.current?.click()}
          >
            <input
              ref={importFileRef}
              type="file"
              accept=".json"
              style={{ display: 'none' }}
              onChange={e => { handleImportFile(e.target.files[0]); e.target.value = ''; }}
            />
            {importColFileName ? (
              <div className="apt-import-file-info">
                <span className="apt-import-file-icon">✓</span>
                <span className="apt-import-file-name">{importColFileName}</span>
                <button className="apt-import-file-clear" onClick={e => { e.stopPropagation(); setImportColFileName(''); setImportColJson(''); setImportColError(''); setImportColCustomName(''); }}>✕</button>
              </div>
            ) : (
              <>
                <div className="apt-import-drop-icon">↓</div>
                <p>Drag & drop a <strong>.json</strong> file here</p>
                <p className="apt-import-drop-or">or click to select file</p>
              </>
            )}
          </div>

          {/* OR divider */}
          <div className="apt-import-divider"><span>OR</span></div>

          {/* Paste JSON */}
          <textarea
            className="apt-curl-textarea"
            rows={6}
            placeholder='Paste Postman collection JSON here...'
            value={importColJson}
            onChange={e => {
              const text = e.target.value;
              setImportColJson(text);
              setImportColError('');
              setImportColFileName('');
              syncImportConflictDefaults(text);
            }}
          />

          {/* Error */}
          {importColError && (
            <div className="apt-json-err"><span>⚠</span>{importColError}</div>
          )}

          {/* Preview info */}
          {importPreview && !importColError && (
            <div className="apt-import-preview">
              <span className="apt-import-preview-name">{importPreview.name}</span>
              <span className="apt-import-preview-meta">{importPreview.itemCount} request{importPreview.itemCount !== 1 ? 's' : ''}</span>
              {importPreview.varCount > 0 && (
                <span className="apt-import-preview-meta">
                  {importPreview.varCount} variable{importPreview.varCount !== 1 ? 's' : ''} ({importPreview.existingMatch && importColConflictMode === 'replace' ? 'will update env' : 'will create env'})
                </span>
              )}
            </div>
          )}

          {/* Duplicate collection conflict resolution */}
          {importPreview?.existingMatch && (
            <div className="apt-import-conflict">
              <div className="apt-import-conflict-head">
                <span>⚠</span>
                <span>
                  A collection named <strong>{importPreview.existingMatch.name}</strong> already exists. Choose how to import:
                </span>
              </div>

              <div className="apt-import-conflict-opts">
                <label className={`apt-conflict-opt ${importColConflictMode === 'copy' ? 'active' : ''}`}>
                  <input
                    type="radio"
                    name="import-conflict-mode"
                    checked={importColConflictMode === 'copy'}
                    onChange={() => {
                      setImportColConflictMode('copy');
                      setImportColError('');
                      if (!importColCustomName.trim()) {
                        setImportColCustomName(getUniqueCollectionName(importPreview.name, collections));
                      }
                    }}
                  />
                  <div>
                    <div className="apt-conflict-title">Import as Copy (Duplicate)</div>
                    <div className="apt-conflict-desc">Keep existing collection and save this import under a new name.</div>
                  </div>
                </label>

                {importColConflictMode === 'copy' && (
                  <div className="apt-conflict-rename">
                    <label className="apt-form-label" htmlFor="import-rename-input">New Collection Name</label>
                    <input
                      id="import-rename-input"
                      className="apt-field"
                      value={importColCustomName}
                      onChange={(e) => { setImportColCustomName(e.target.value); setImportColError(''); }}
                      placeholder={`${importPreview.name} (Copy)`}
                    />
                  </div>
                )}

                <label className={`apt-conflict-opt ${importColConflictMode === 'replace' ? 'active' : ''}`}>
                  <input
                    type="radio"
                    name="import-conflict-mode"
                    checked={importColConflictMode === 'replace'}
                    onChange={() => { setImportColConflictMode('replace'); setImportColError(''); }}
                  />
                  <div>
                    <div className="apt-conflict-title">Replace Existing Collection</div>
                    <div className="apt-conflict-desc">
                      Overwrite the {importPreview.existingMatch.requests.length} request{importPreview.existingMatch.requests.length !== 1 ? 's' : ''} in &ldquo;{importPreview.existingMatch.name}&rdquo; with this import.
                    </div>
                  </div>
                </label>
              </div>
            </div>
          )}

          <div className="apt-modal-actions">
            <button
              className="apt-send-btn"
              style={{ borderRadius: 4 }}
              onClick={() => doImportCollection(importColJson)}
              disabled={!importColJson.trim() || (Boolean(importPreview?.existingMatch) && importColConflictMode === 'copy' && !importColCustomName.trim())}
            >
              {importPreview?.existingMatch
                ? importColConflictMode === 'replace'
                  ? 'Replace Collection'
                  : 'Import as Copy'
                : 'Import Collection'}
            </button>
            <button className="apt-btn-ghost" onClick={() => { setShowImportColModal(false); setImportColJson(''); setImportColError(''); setImportColFileName(''); setImportColCustomName(''); }}>Cancel</button>
          </div>
        </Modal>
      )}

      {showEnvModal && (
        <Modal title="Manage Environments" onClose={() => setShowEnvModal(false)} wide>
          <div className="apt-env-layout">
            <div className="apt-env-list">
              <div className="apt-env-list-head">Environments</div>
              {environments.map(e => (
                <div key={e.id} className={`apt-env-item ${envSelId === e.id ? 'active' : ''}`} onClick={() => setEnvSelId(e.id)}>
                  <span>{e.name}</span>
                  {e.id !== 'none' && <button className="apt-env-del" onClick={ev => { ev.stopPropagation(); deleteEnv(e.id); }}>✕</button>}
                </div>
              ))}
              <div className="apt-env-new">
                <input className="apt-field" placeholder="New env name…" value={newEnvName}
                  onChange={e => setNewEnvName(e.target.value)} onKeyDown={e => e.key === 'Enter' && createEnv()} />
                <button className="apt-send-btn" style={{ padding: '6px 12px' }} onClick={createEnv}>+</button>
              </div>
            </div>
            <div className="apt-env-vars">
              {(() => {
                const env = environments.find(e => e.id === envSelId);
                if (!env) return <p className="apt-hint">Select an environment.</p>;
                if (env.id === 'none') return <p className="apt-hint">"No Environment" is a read-only placeholder.</p>;
                return (
                  <>
                    <div className="apt-env-vars-head">
                      <span>Variables in <strong>{env.name}</strong></span>
                      <button className="apt-send-btn" style={{ fontSize: 11, padding: '4px 12px' }} onClick={() => { setActiveEnvId(envSelId); setShowEnvModal(false); }}>Set Active</button>
                    </div>
                    <div className="apt-kv-header apt-env-kv-h"><span>Key</span><span>Value</span><span /></div>
                    {env.vars.map((v, i) => (
                      <div key={i} className="apt-kv-row apt-env-kv-r">
                        <input className="apt-field" placeholder="VARIABLE_NAME" value={v.key} onChange={e => updateEnvVar(env.id, i, 'key', e.target.value)} />
                        <input className="apt-field" placeholder="value" value={v.value} onChange={e => updateEnvVar(env.id, i, 'value', e.target.value)} />
                        <button className="apt-kv-rm" onClick={() => removeEnvVar(env.id, i)}>✕</button>
                      </div>
                    ))}
                    <button className="apt-add-row" onClick={() => addEnvVar(env.id)}>+ Add Variable</button>
                    <p className="apt-env-hint">Use <code>{'{{VARIABLE_NAME}}'}</code> in URL, headers, body, or auth fields</p>
                  </>
                );
              })()}
            </div>
          </div>
        </Modal>
      )}

      {/* ═══ TOAST ═══ */}
      {toast && (
        <div className="apt-toast">
          <span className="apt-toast-icon">✓</span>
          {toast}
        </div>
      )}
    </div>
  );
}

/* ── Syntax-highlighted pre (token-based, no double-replace) ── */
function SyntaxPre({ code, lang }) {
  const KW = {
    cURL: null,
    Python: new Set(['import','from','def','class','return','if','else','elif','for','in','while','try','except','with','as','not','and','or','True','False','None','print']),
    TypeScript: new Set(['const','let','var','function','return','if','else','for','while','import','from','export','await','async','new','typeof','class','interface','type','unknown','void','null','undefined','true','false']),
    Go: new Set(['package','import','func','var','const','if','else','for','return','defer','nil','main','string','error']),
    Java: new Set(['import','var','new','public','private','class','return','if','else','for','void','static','final','throws','null','true','false']),
    PHP: new Set(['echo','function','return','if','else','for','while','new','null','true','false']),
    Ruby: new Set(['require','def','end','class','return','if','else','unless','do','puts','nil','true','false']),
  };
  const CURL_FLAGS = new Set(['-X','-H','-d','-u','-L','-k','-s','-v','--location','--header','--data','--data-raw','--request','--compressed','--silent','--insecure']);
  const keywords = KW[lang] || null;

  const tokenize = (text) => {
    const tokens = []; // { type, value }
    let i = 0;
    while (i < text.length) {
      // Strings
      if (text[i] === '"' || text[i] === "'") {
        const q = text[i];
        let j = i + 1;
        while (j < text.length && text[j] !== q) { if (text[j] === '\\') j++; j++; }
        tokens.push({ type: 'str', value: text.slice(i, j + 1) });
        i = j + 1;
        continue;
      }
      // URLs
      if (text.slice(i, i + 8).match(/^https?:\/\//)) {
        let j = i;
        while (j < text.length && !/[\s'"]/.test(text[j])) j++;
        tokens.push({ type: 'url', value: text.slice(i, j) });
        i = j;
        continue;
      }
      // Comments (// or # at start of line)
      if ((text[i] === '/' && text[i + 1] === '/') || (text[i] === '#' && (i === 0 || text[i - 1] === '\n'))) {
        let j = i;
        while (j < text.length && text[j] !== '\n') j++;
        tokens.push({ type: 'cmt', value: text.slice(i, j) });
        i = j;
        continue;
      }
      // PHP variables
      if (text[i] === '$' && lang === 'PHP') {
        let j = i + 1;
        while (j < text.length && /\w/.test(text[j])) j++;
        tokens.push({ type: 'var', value: text.slice(i, j) });
        i = j;
        continue;
      }
      // Words / flags
      if (/[\w-]/.test(text[i]) || (text[i] === '-' && i + 1 < text.length && /[\w-]/.test(text[i + 1]))) {
        let j = i;
        if (text[i] === '-') { // flags like -H, --header
          while (j < text.length && /[\w-]/.test(text[j])) j++;
        } else {
          while (j < text.length && /[\w.]/.test(text[j])) j++;
        }
        const word = text.slice(i, j);
        if (lang === 'cURL' && word === 'curl') {
          tokens.push({ type: 'cmd', value: word });
        } else if (lang === 'cURL' && CURL_FLAGS.has(word)) {
          tokens.push({ type: 'flag', value: word });
        } else if (keywords && keywords.has(word)) {
          tokens.push({ type: 'kw', value: word });
        } else if (/^\d[\d.]*$/.test(word)) {
          tokens.push({ type: 'num', value: word });
        } else {
          tokens.push({ type: 'plain', value: word });
        }
        i = j;
        continue;
      }
      // Whitespace / symbols — plain
      tokens.push({ type: 'plain', value: text[i] });
      i++;
    }
    return tokens;
  };

  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const html = tokenize(code).map(t => {
    const v = esc(t.value);
    if (t.type === 'plain') return v;
    return `<span class="syn-${t.type}">${v}</span>`;
  }).join('');

  return <pre dangerouslySetInnerHTML={{ __html: html }} />;
}

/* ── Autocomplete Input ─────────────────────────────────── */
function AutocompleteInput({ value, onChange, placeholder, suggestions, className }) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const wrapRef = useRef(null);
  const listRef = useRef(null);

  const filtered = suggestions.filter(s =>
    !value ? true : s.toLowerCase().includes(value.toLowerCase())
  );

  // close on outside click
  useEffect(() => {
    const handler = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // scroll highlighted item into view
  useEffect(() => {
    if (highlighted >= 0 && listRef.current) {
      const item = listRef.current.children[highlighted];
      if (item) item.scrollIntoView({ block: 'nearest' });
    }
  }, [highlighted]);

  const onKeyDown = (e) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { setOpen(true); setHighlighted(0); e.preventDefault(); }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlighted(h => (h + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlighted(h => (h - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter' && highlighted >= 0 && filtered[highlighted]) {
      e.preventDefault();
      onChange(filtered[highlighted]);
      setOpen(false);
      setHighlighted(-1);
    } else if (e.key === 'Escape') {
      setOpen(false);
      setHighlighted(-1);
    }
  };

  return (
    <div className="apt-ac-wrap" ref={wrapRef}>
      <input
        className={className}
        placeholder={placeholder}
        value={value}
        onChange={e => { onChange(e.target.value); setOpen(true); setHighlighted(-1); }}
        onFocus={() => { setOpen(true); setHighlighted(-1); }}
        onKeyDown={onKeyDown}
      />
      {open && filtered.length > 0 && (
        <div className="apt-ac-dropdown" ref={listRef}>
          {filtered.map((s, i) => (
            <div
              key={s}
              className={`apt-ac-item ${i === highlighted ? 'apt-ac-item--hl' : ''}`}
              onMouseEnter={() => setHighlighted(i)}
              onMouseDown={(e) => { e.preventDefault(); onChange(s); setOpen(false); }}
            >
              {s}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── KV table ────────────────────────────────────────────── */
function KVTable({ rows, onAdd, onUpdate, onRemove, kPlaceholder, vPlaceholder, keySuggestions }) {
  return (
    <div className="apt-kv">
      <div className="apt-kv-header"><span /><span>Key</span><span>Value</span><span /></div>
      {rows.map((row, i) => (
        <div key={i} className="apt-kv-row">
          <input type="checkbox" checked={row.enabled} onChange={e => onUpdate(i, 'enabled', e.target.checked)} />
          {keySuggestions ? (
            <AutocompleteInput
              className="apt-field apt-field--mono"
              placeholder={kPlaceholder}
              value={row.key}
              onChange={val => onUpdate(i, 'key', val)}
              suggestions={keySuggestions}
            />
          ) : (
            <input className="apt-field apt-field--mono" placeholder={kPlaceholder} value={row.key} onChange={e => onUpdate(i, 'key', e.target.value)} />
          )}
          <input className="apt-field apt-field--mono" placeholder={vPlaceholder} value={row.value} onChange={e => onUpdate(i, 'value', e.target.value)} />
          <button className="apt-kv-rm" onClick={() => onRemove(i)}>✕</button>
        </div>
      ))}
      <button className="apt-add-row" onClick={onAdd}>+ Add Row</button>
    </div>
  );
}

/* ── Modal ───────────────────────────────────────────────── */
function Modal({ title, onClose, children, wide }) {
  return (
    <div className="apt-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className={`apt-modal ${wide ? 'apt-modal--wide' : ''}`}>
        <div className="apt-modal-head"><span>{title}</span><button className="apt-modal-x" onClick={onClose}>✕</button></div>
        <div className="apt-modal-body">{children}</div>
      </div>
    </div>
  );
}

/* ── Field wrapper ───────────────────────────────────────── */
function Field({ label, children }) {
  return <div className="apt-form-field"><label className="apt-form-label">{label}</label>{children}</div>;
}
