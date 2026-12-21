/**
 * Recursive tree utilities for Collections supporting both direct root-level requests
 * and arbitrarily nested folders/subfolders (100% backward-compatible with flat collections).
 */

const uid = () => `fld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export function createFolder(name, overrides = {}) {
  return {
    id: uid(),
    name: (name || 'New Folder').trim() || 'New Folder',
    requests: [],
    folders: [],
    ...overrides,
  };
}

/**
 * Flatten all requests in a collection (root + nested folders) with folder path metadata.
 */
export function getAllCollectionRequests(collection) {
  const results = [];
  if (!collection) return results;

  (collection.requests || []).forEach((req) => {
    results.push({ req, folderId: null, folderPath: [] });
  });

  const walkFolders = (folders, pathSoFar) => {
    (folders || []).forEach((folder) => {
      const nextPath = [...pathSoFar, folder.name];
      (folder.requests || []).forEach((req) => {
        results.push({ req, folderId: folder.id, folderPath: nextPath });
      });
      walkFolders(folder.folders, nextPath);
    });
  };

  walkFolders(collection.folders, []);
  return results;
}

/**
 * Count total requests across root and all nested subfolders.
 */
export function countCollectionRequests(collection) {
  return getAllCollectionRequests(collection).length;
}

/**
 * List all folders/subfolders in a collection for dropdowns (e.g. Save Request modal).
 */
export function getAllCollectionFolders(collection) {
  const out = [];
  if (!collection) return out;

  const walk = (folders, depth, pathParts) => {
    (folders || []).forEach((f) => {
      const nextParts = [...pathParts, f.name];
      out.push({
        id: f.id,
        name: f.name,
        depth,
        pathLabel: nextParts.join(' / '),
        requestCount: countFolderRequests(f),
      });
      walk(f.folders, depth + 1, nextParts);
    });
  };

  walk(collection.folders, 0, []);
  return out;
}

export function countFolderRequests(folder) {
  if (!folder) return 0;
  let total = (folder.requests || []).length;
  (folder.folders || []).forEach((sub) => {
    total += countFolderRequests(sub);
  });
  return total;
}

/**
 * Find a folder by ID anywhere in a collection tree.
 */
export function findFolderById(collection, folderId) {
  if (!collection || !folderId) return null;
  const search = (folders) => {
    for (const f of folders || []) {
      if (f.id === folderId) return f;
      const hit = search(f.folders);
      if (hit) return hit;
    }
    return null;
  };
  return search(collection.folders);
}

/**
 * Find a request and its folder breadcrumb path anywhere inside a collection.
 */
export function findRequestLocation(collection, requestId) {
  if (!collection || !requestId) return null;
  const all = getAllCollectionRequests(collection);
  return all.find((entry) => entry.req?.id === requestId) || null;
}

/**
 * Add a new folder either at collection root (parentFolderId == null) or inside a parent folder.
 */
export function addFolderToCollection(collection, parentFolderId, folderObj) {
  const newFolder = folderObj || createFolder('New Folder');
  if (!parentFolderId) {
    return {
      ...collection,
      folders: [...(collection.folders || []), newFolder],
    };
  }

  const mapFolders = (folders) =>
    (folders || []).map((f) => {
      if (f.id === parentFolderId) {
        return { ...f, folders: [...(f.folders || []), newFolder] };
      }
      return { ...f, folders: mapFolders(f.folders) };
    });

  return {
    ...collection,
    folders: mapFolders(collection.folders),
  };
}

/**
 * Rename a folder anywhere inside a collection.
 */
export function renameFolderInCollection(collection, folderId, newName) {
  const clean = (newName || '').trim();
  if (!clean) return collection;

  const mapFolders = (folders) =>
    (folders || []).map((f) => ({
      ...f,
      name: f.id === folderId ? clean : f.name,
      folders: mapFolders(f.folders),
    }));

  return {
    ...collection,
    folders: mapFolders(collection.folders),
  };
}

/**
 * Delete a folder (and its children) anywhere inside a collection.
 */
export function deleteFolderFromCollection(collection, folderId) {
  const filterFolders = (folders) =>
    (folders || [])
      .filter((f) => f.id !== folderId)
      .map((f) => ({ ...f, folders: filterFolders(f.folders) }));

  return {
    ...collection,
    folders: filterFolders(collection.folders),
  };
}

/**
 * Add or update a request inside a target folder (or collection root if folderId is falsy).
 */
export function upsertRequestInCollection(collection, folderId, reqData) {
  // First remove existing copy if moving across folders, or update in place if same location
  const existingLoc = findRequestLocation(collection, reqData.id);
  const targetFolderId = folderId || null;

  if (existingLoc && existingLoc.folderId === targetFolderId) {
    return updateRequestInCollection(collection, reqData.id, () => reqData);
  }

  const base = existingLoc ? deleteRequestFromCollection(collection, reqData.id) : collection;

  if (!targetFolderId) {
    return {
      ...base,
      requests: [...(base.requests || []), reqData],
    };
  }

  const mapFolders = (folders) =>
    (folders || []).map((f) => {
      if (f.id === targetFolderId) {
        return { ...f, requests: [...(f.requests || []), reqData] };
      }
      return { ...f, folders: mapFolders(f.folders) };
    });

  return {
    ...base,
    folders: mapFolders(base.folders),
  };
}

/**
 * Update a request by ID anywhere in the collection tree (root or nested subfolder).
 */
export function updateRequestInCollection(collection, requestId, updaterFn) {
  const mapReqs = (reqs) =>
    (reqs || []).map((r) => (r.id === requestId ? updaterFn(r) : r));

  const mapFolders = (folders) =>
    (folders || []).map((f) => ({
      ...f,
      requests: mapReqs(f.requests),
      folders: mapFolders(f.folders),
    }));

  return {
    ...collection,
    requests: mapReqs(collection.requests),
    folders: mapFolders(collection.folders),
  };
}

/**
 * Delete a request by ID from root or any nested subfolder.
 */
export function deleteRequestFromCollection(collection, requestId) {
  const filterReqs = (reqs) => (reqs || []).filter((r) => r.id !== requestId);
  const mapFolders = (folders) =>
    (folders || []).map((f) => ({
      ...f,
      requests: filterReqs(f.requests),
      folders: mapFolders(f.folders),
    }));

  return {
    ...collection,
    requests: filterReqs(collection.requests),
    folders: mapFolders(collection.folders),
  };
}

/**
 * Preserve Postman v2.1 nested folder hierarchy when importing a Postman collection.
 */
export function parsePostmanTree(items, parsePostmanRequest) {
  const requests = [];
  const folders = [];

  (items || []).forEach((item) => {
    if (Array.isArray(item.item) && !item.request) {
      const nested = parsePostmanTree(item.item, parsePostmanRequest);
      folders.push(
        createFolder(item.name || 'Folder', {
          requests: nested.requests,
          folders: nested.folders,
        })
      );
    } else if (item.request) {
      requests.push(parsePostmanRequest(item));
    }
  });

  return { requests, folders };
}

/**
 * Convert a collection's nested folders + requests into Postman v2.1 `item` array.
 */
export function toPostmanItems(collection, mapRequestToPostman) {
  const convertNode = (node) => {
    const out = [];
    (node.folders || []).forEach((f) => {
      out.push({
        name: f.name,
        item: convertNode(f),
      });
    });
    (node.requests || []).forEach((r) => {
      out.push(mapRequestToPostman(r));
    });
    return out;
  };
  return convertNode(collection);
}
