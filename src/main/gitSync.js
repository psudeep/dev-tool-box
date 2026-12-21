const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { stringifyYaml, parseYaml } = require('./yaml');

const SAFE_BRANCH_RE = /^[A-Za-z0-9._/-]+$/;
const SAFE_REPO_URL_RE = /^(https:\/\/[^\s]+|git@[^\s:]+:[^\s]+|ssh:\/\/[^\s]+|file:\/\/[^\s]+|\/[^\s]+)$/i;

function execGit(args, options = {}) {
  const { cwd, timeout = 60000, extraEnv = {} } = options;
  return new Promise((resolve) => {
    execFile(
      'git',
      args,
      {
        cwd,
        timeout,
        maxBuffer: 10 * 1024 * 1024,
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: '0',
          ...extraEnv,
        },
      },
      (err, stdout, stderr) => {
        if (err) {
          const msg = (stderr || stdout || err.message || 'Git command failed').trim();
          resolve({ ok: false, stdout: stdout || '', stderr: stderr || '', error: msg });
          return;
        }
        resolve({ ok: true, stdout: stdout || '', stderr: stderr || '', error: '' });
      }
    );
  });
}

function buildAuthArgs(repoUrl, token) {
  if (!token || !String(token).trim()) return [];
  if (repoUrl && !/^https:\/\//i.test(repoUrl.trim())) return [];
  const encoded = Buffer.from(`x-access-token:${String(token).trim()}`, 'utf-8').toString('base64');
  return ['-c', `http.extraHeader=AUTHORIZATION: basic ${encoded}`];
}

function isValidBranchName(name) {
  if (!name || typeof name !== 'string') return false;
  const trimmed = name.trim();
  if (!SAFE_BRANCH_RE.test(trimmed)) return false;
  if (trimmed.startsWith('-') || trimmed.startsWith('/') || trimmed.endsWith('/')) return false;
  if (trimmed.includes('..') || trimmed.endsWith('.lock')) return false;
  return true;
}

function slugify(text, fallback = 'item') {
  const base = String(text || fallback)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || fallback;
}

function shortId(id) {
  return String(id || 'id')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 12) || 'item';
}

function serializeResource(obj, format) {
  if (format === 'json') {
    return `${JSON.stringify(obj, null, 2)}\n`;
  }
  return stringifyYaml(obj);
}

function parseResourceFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf-8');
  if (filePath.endsWith('.json')) {
    return JSON.parse(raw);
  }
  return parseYaml(raw);
}

function syncResourceDir(dirPath, items, format, nameField = 'name') {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
  const ext = format === 'json' ? 'json' : 'yaml';
  const writtenFiles = new Set();

  (items || []).forEach((item) => {
    const label = item[nameField] || item.title || 'item';
    const fileName = `${slugify(label)}--${shortId(item.id)}.${ext}`;
    const fullPath = path.join(dirPath, fileName);
    fs.writeFileSync(fullPath, serializeResource(item, format), 'utf-8');
    writtenFiles.add(fileName);
  });

  // Remove stale resource files (including switched format extensions)
  const existing = fs.readdirSync(dirPath);
  existing.forEach((f) => {
    if ((f.endsWith('.yaml') || f.endsWith('.yml') || f.endsWith('.json')) && !writtenFiles.has(f)) {
      fs.unlinkSync(path.join(dirPath, f));
    }
  });
}

function readResourceDir(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  const files = fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith('.yaml') || f.endsWith('.yml') || f.endsWith('.json'))
    .sort();
  const items = [];
  files.forEach((f) => {
    try {
      const parsed = parseResourceFile(path.join(dirPath, f));
      if (parsed && typeof parsed === 'object') {
        items.push(parsed);
      }
    } catch {
      // Skip unreadable file
    }
  });
  return items;
}

function detectRepoFormat(repoPath) {
  const metaDir = path.join(repoPath, '.devtoolbox');
  for (const ext of ['yaml', 'yml', 'json']) {
    const p = path.join(metaDir, `project.${ext}`);
    if (fs.existsSync(p)) {
      try {
        const meta = parseResourceFile(p);
        if (meta?.format === 'json' || meta?.format === 'yaml') return meta.format;
      } catch {
        // Fallback below
      }
      return ext === 'json' ? 'json' : 'yaml';
    }
  }
  return 'yaml';
}

async function checkGitAvailable() {
  const res = await execGit(['--version']);
  return { available: res.ok, version: res.stdout.trim(), error: res.error };
}

async function cloneRepo({ repoUrl, targetDir, token }) {
  const cleanUrl = (repoUrl || '').trim();
  if (!cleanUrl || !SAFE_REPO_URL_RE.test(cleanUrl)) {
    return { ok: false, error: 'Please enter a valid Git repository URL (https:// or git@).' };
  }
  if (!targetDir || !String(targetDir).trim()) {
    return { ok: false, error: 'Please select a local destination folder.' };
  }

  // Derive repo subfolder name if targetDir already exists and is non-empty
  let destPath = path.resolve(targetDir);
  if (fs.existsSync(destPath)) {
    const entries = fs.readdirSync(destPath);
    if (entries.length > 0) {
      const repoName = slugify(path.basename(cleanUrl).replace(/\.git$/i, ''), 'dev-toolbox-repo');
      destPath = path.join(destPath, repoName);
    }
  }

  const authArgs = buildAuthArgs(cleanUrl, token);
  const res = await execGit([...authArgs, 'clone', cleanUrl, destPath]);
  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  const status = await inspectRepo(destPath);
  return { ok: true, repoPath: destPath, status };
}

async function inspectRepo(repoPath) {
  if (!repoPath || !fs.existsSync(repoPath)) {
    return { ok: false, isGitRepo: false, error: 'Repository folder does not exist.' };
  }

  const top = await execGit(['rev-parse', '--is-inside-work-tree'], { cwd: repoPath });
  if (!top.ok || top.stdout.trim() !== 'true') {
    return { ok: false, isGitRepo: false, error: 'Selected folder is not a Git repository.' };
  }

  const [branchRes, branchesRes, remoteRes, statusRes, logRes] = await Promise.all([
    execGit(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repoPath }),
    execGit(['branch', '--format=%(refname:short)'], { cwd: repoPath }),
    execGit(['remote', 'get-url', 'origin'], { cwd: repoPath }),
    execGit(['status', '--porcelain'], { cwd: repoPath }),
    execGit(['log', '-n', '10', '--pretty=format:%h%x1f%s%x1f%an%x1f%ar'], { cwd: repoPath }),
  ]);

  const branch = branchRes.ok ? branchRes.stdout.trim() : 'main';
  const branches = branchesRes.ok
    ? branchesRes.stdout
        .split('\n')
        .map((b) => b.trim())
        .filter(Boolean)
    : [branch];
  const remoteUrl = remoteRes.ok ? remoteRes.stdout.trim() : '';

  const changes = statusRes.ok
    ? statusRes.stdout
        .split('\n')
        .filter((line) => line.trim().length > 0)
        .map((line) => ({
          status: line.slice(0, 2).trim() || 'M',
          file: line.slice(3).trim(),
        }))
    : [];

  const commits = logRes.ok && logRes.stdout.trim()
    ? logRes.stdout
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [hash, message, author, date] = line.split('\x1f');
          return { hash, message, author, date };
        })
    : [];

  const format = detectRepoFormat(repoPath);
  const colCount = readResourceDir(path.join(repoPath, 'collections')).length;
  const envCount = readResourceDir(path.join(repoPath, 'environments')).length;
  const noteCount = readResourceDir(path.join(repoPath, 'notes')).length;
  const flowCount = readResourceDir(path.join(repoPath, 'workflows')).length;

  return {
    ok: true,
    isGitRepo: true,
    repoPath,
    branch,
    branches,
    remoteUrl,
    changes,
    commits,
    format,
    resourceCounts: {
      collections: colCount,
      environments: envCount,
      notes: noteCount,
      workflows: flowCount,
    },
  };
}

function exportWorkspaceToRepo({ repoPath, format = 'yaml', includeNotes = true, workspaceData = {} }) {
  if (!repoPath || !fs.existsSync(repoPath)) {
    return { ok: false, error: 'Repository folder does not exist.' };
  }
  const safeFormat = format === 'json' ? 'json' : 'yaml';
  const ext = safeFormat === 'json' ? 'json' : 'yaml';

  const metaDir = path.join(repoPath, '.devtoolbox');
  if (!fs.existsSync(metaDir)) fs.mkdirSync(metaDir, { recursive: true });

  // Clean old project meta extension if format toggled
  ['yaml', 'yml', 'json'].forEach((otherExt) => {
    const p = path.join(metaDir, `project.${otherExt}`);
    if (otherExt !== ext && fs.existsSync(p)) fs.unlinkSync(p);
  });

  const collections = Array.isArray(workspaceData['api-collections'])
    ? workspaceData['api-collections']
    : [];
  const environments = (Array.isArray(workspaceData['api-environments'])
    ? workspaceData['api-environments']
    : []
  ).filter((env) => env && env.id !== 'none');
  const notes = includeNotes && Array.isArray(workspaceData['dev-toolbox-notes'])
    ? workspaceData['dev-toolbox-notes']
    : [];
  const workflows = Array.isArray(workspaceData['api-workflows'])
    ? workspaceData['api-workflows']
    : [];

  const projectMeta = {
    schemaVersion: 1,
    tool: 'Dev Toolbox',
    format: safeFormat,
    includeNotes: Boolean(includeNotes),
    updatedAt: new Date().toISOString(),
    counts: {
      collections: collections.length,
      environments: environments.length,
      notes: notes.length,
      workflows: workflows.length,
    },
  };

  fs.writeFileSync(
    path.join(metaDir, `project.${ext}`),
    serializeResource(projectMeta, safeFormat),
    'utf-8'
  );

  syncResourceDir(path.join(repoPath, 'collections'), collections, safeFormat, 'name');
  syncResourceDir(path.join(repoPath, 'environments'), environments, safeFormat, 'name');
  if (workflows.length > 0 || fs.existsSync(path.join(repoPath, 'workflows'))) {
    syncResourceDir(path.join(repoPath, 'workflows'), workflows, safeFormat, 'name');
  }
  if (includeNotes) {
    syncResourceDir(path.join(repoPath, 'notes'), notes, safeFormat, 'title');
  }

  return {
    ok: true,
    format: safeFormat,
    counts: projectMeta.counts,
  };
}

function importRepoToWorkspace({ repoPath, workspaceStore }) {
  if (!repoPath || !fs.existsSync(repoPath)) {
    return { ok: false, error: 'Repository folder does not exist.' };
  }

  const collections = readResourceDir(path.join(repoPath, 'collections'));
  const repoEnvs = readResourceDir(path.join(repoPath, 'environments'));
  const notes = readResourceDir(path.join(repoPath, 'notes'));
  const workflows = readResourceDir(path.join(repoPath, 'workflows'));

  const defaultNoneEnv = { id: 'none', name: 'No Environment', vars: [] };
  const mergedEnvs = [defaultNoneEnv, ...repoEnvs.filter((e) => e && e.id !== 'none')];

  if (workspaceStore) {
    workspaceStore.set('api-collections', collections);
    workspaceStore.set('api-environments', mergedEnvs);
    if (notes.length > 0) {
      workspaceStore.set('dev-toolbox-notes', notes);
    }
    if (workflows.length > 0) {
      workspaceStore.set('api-workflows', workflows);
    }
  }

  return {
    ok: true,
    counts: {
      collections: collections.length,
      environments: repoEnvs.length,
      notes: notes.length,
    },
    data: {
      'api-collections': collections,
      'api-environments': mergedEnvs,
      ...(notes.length > 0 ? { 'dev-toolbox-notes': notes } : {}),
      ...(workflows.length > 0 ? { 'api-workflows': workflows } : {}),
    },
  };
}

async function createBranch({ repoPath, branchName }) {
  if (!isValidBranchName(branchName)) {
    return { ok: false, error: 'Invalid branch name. Use letters, numbers, -, _, /, or .' };
  }
  const res = await execGit(['checkout', '-b', branchName.trim()], { cwd: repoPath });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, status: await inspectRepo(repoPath) };
}

async function checkoutBranch({ repoPath, branchName }) {
  if (!isValidBranchName(branchName)) {
    return { ok: false, error: 'Invalid branch name.' };
  }
  const res = await execGit(['checkout', branchName.trim()], { cwd: repoPath });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, status: await inspectRepo(repoPath) };
}

async function mergeBranch({ repoPath, sourceBranch }) {
  if (!isValidBranchName(sourceBranch)) {
    return { ok: false, error: 'Invalid source branch name.' };
  }
  const res = await execGit(['merge', sourceBranch.trim()], { cwd: repoPath });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, stdout: res.stdout.trim(), status: await inspectRepo(repoPath) };
}

async function commitChanges({ repoPath, message, authorName, authorEmail }) {
  const cleanMsg = (message || '').trim();
  if (!cleanMsg) {
    return { ok: false, error: 'Please enter a commit message.' };
  }

  const addRes = await execGit(['add', '-A'], { cwd: repoPath });
  if (!addRes.ok) return { ok: false, error: addRes.error };

  const statusRes = await execGit(['status', '--porcelain'], { cwd: repoPath });
  if (statusRes.ok && !statusRes.stdout.trim()) {
    return { ok: false, error: 'Nothing to commit — working tree is clean.' };
  }

  const authorArgs = [];
  if (authorName && authorName.trim()) {
    authorArgs.push('-c', `user.name=${authorName.trim()}`);
  }
  if (authorEmail && authorEmail.trim()) {
    authorArgs.push('-c', `user.email=${authorEmail.trim()}`);
  }

  const commitRes = await execGit([...authorArgs, 'commit', '-m', cleanMsg], { cwd: repoPath });
  if (!commitRes.ok) return { ok: false, error: commitRes.error };

  return { ok: true, stdout: commitRes.stdout.trim(), status: await inspectRepo(repoPath) };
}

async function pullRepo({ repoPath, token }) {
  const remoteRes = await execGit(['remote', 'get-url', 'origin'], { cwd: repoPath });
  const remoteUrl = remoteRes.ok ? remoteRes.stdout.trim() : '';
  const authArgs = buildAuthArgs(remoteUrl, token);
  const res = await execGit([...authArgs, 'pull'], { cwd: repoPath });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, stdout: res.stdout.trim(), status: await inspectRepo(repoPath) };
}

async function pushRepo({ repoPath, token }) {
  const [remoteRes, branchRes] = await Promise.all([
    execGit(['remote', 'get-url', 'origin'], { cwd: repoPath }),
    execGit(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repoPath }),
  ]);
  const remoteUrl = remoteRes.ok ? remoteRes.stdout.trim() : '';
  const branch = branchRes.ok ? branchRes.stdout.trim() : 'main';
  const authArgs = buildAuthArgs(remoteUrl, token);
  const res = await execGit([...authArgs, 'push', '-u', 'origin', branch], { cwd: repoPath });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, stdout: res.stdout.trim(), status: await inspectRepo(repoPath) };
}

module.exports = {
  checkGitAvailable,
  cloneRepo,
  inspectRepo,
  exportWorkspaceToRepo,
  importRepoToWorkspace,
  createBranch,
  checkoutBranch,
  mergeBranch,
  commitChanges,
  pullRepo,
  pushRepo,
};
