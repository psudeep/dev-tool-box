import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import DOMPurify from 'dompurify';
import { storeGet, storeSet, storeGetString, storeSetString } from '../utils/storage';
import './Notes.css';

const STORAGE_NOTES_KEY = 'dev-toolbox-notes';
const STORAGE_ACTIVE_KEY = 'dev-toolbox-active-note';
const STORAGE_SIDEBAR_KEY = 'dev-toolbox-notes-sidebar-width';

const FONT_FAMILIES = [
  { id: 'sans', label: 'Sans Serif', css: "-apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto, sans-serif" },
  { id: 'serif', label: 'Serif', css: "Georgia, 'Iowan Old Style', 'Times New Roman', serif" },
  { id: 'mono', label: 'Monospace', css: "'SF Mono', 'JetBrains Mono', Menlo, Monaco, Consolas, monospace" },
  { id: 'humanist', label: 'Humanist', css: "'Avenir Next', 'Segoe UI', Candara, Optima, sans-serif" },
];

const FONT_SIZES = [13, 14, 15, 16, 18, 20, 22, 24];

const HEADING_OPTIONS = [
  { value: 'p', label: 'Normal Text' },
  { value: 'h1', label: 'Heading 1' },
  { value: 'h2', label: 'Heading 2' },
  { value: 'h3', label: 'Heading 3' },
  { value: 'h4', label: 'Heading 4' },
];

const SANITIZE_CONFIG = {
  ADD_TAGS: ['input'],
  ADD_ATTR: ['type', 'checked', 'data-checked', 'class', 'contenteditable'],
};

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const WELCOME_NOTE = {
  id: 'welcome-note',
  title: 'Welcome to Dev Toolbox Notes',
  content: `<h2>Quick Developer Scratchpad</h2><p>Capture architecture ideas, sprint checklists, SQL snippets, and meeting notes — all stored locally on your machine.</p><h3>Formatting Highlights</h3><ul><li><strong>Bold</strong>, <em>italic</em>, <u>underline</u>, and <s>strikethrough</s> text</li><li>Multiple heading levels (H1–H4), customizable font family &amp; font size</li><li>Inline <code class="nt-inline-code">code</code> snippets and fenced code blocks</li></ul><blockquote>Pro tip: Use keyboard shortcuts like <strong>⌘B</strong>, <strong>⌘I</strong>, <strong>⌘U</strong>, or select text and click any toolbar button above.</blockquote><h3>Checklist Example</h3><ul class="nt-checklist"><li class="nt-check-item" data-checked="true"><input type="checkbox" class="nt-checkbox" contenteditable="false" checked /><span>Explore the Dev Toolbox rich notes editor</span></li><li class="nt-check-item" data-checked="false"><input type="checkbox" class="nt-checkbox" contenteditable="false" /><span>Create your first project note</span></li><li class="nt-check-item" data-checked="false"><input type="checkbox" class="nt-checkbox" contenteditable="false" /><span>Pin important notes to the top of the list</span></li></ul><pre class="nt-code-block"><code>// Example code block
const notes = localStorage.getItem('dev-toolbox-notes');
console.log('Stored locally &amp; offline-ready');</code></pre><p><br></p>`,
  fontFamily: 'sans',
  fontSize: 15,
  pinned: true,
  createdAt: Date.now(),
  updatedAt: Date.now(),
};

const lsGet = (key, fallback, opts) => storeGet(key, fallback, opts);

const stripHtml = (html) => {
  if (!html) return '';
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
};

const formatRelativeTime = (ts) => {
  if (!ts) return '';
  const diffMs = Date.now() - ts;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

const createEmptyNote = () => ({
  id: uid(),
  title: 'Untitled Note',
  content: '<p><br></p>',
  fontFamily: 'sans',
  fontSize: 15,
  pinned: false,
  createdAt: Date.now(),
  updatedAt: Date.now(),
});

const Notes = () => {
  const [notes, setNotes] = useState(() => {
    const saved = lsGet(STORAGE_NOTES_KEY, null, {
      isDefault: (v) => Array.isArray(v) && v.length === 1 && v[0]?.id === 'welcome-note',
    });
    return Array.isArray(saved) && saved.length > 0 ? saved : [WELCOME_NOTE];
  });

  const [activeId, setActiveId] = useState(() => {
    const savedActive = storeGetString(STORAGE_ACTIVE_KEY, '');
    return savedActive || null;
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'pinned'
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = parseInt(storeGetString(STORAGE_SIDEBAR_KEY, ''), 10);
    return Number.isFinite(saved) ? Math.max(210, Math.min(400, saved)) : 275;
  });
  const [toast, setToast] = useState('');

  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    strikeThrough: false,
    unorderedList: false,
    orderedList: false,
    blockquote: false,
    codeBlock: false,
    inlineCode: false,
    checklist: false,
    block: 'p',
  });

  const editorRef = useRef(null);
  const savedRangeRef = useRef(null);
  const isResizingRef = useRef(false);

  // Ensure activeId always points to an existing note
  const activeNote = useMemo(() => {
    return notes.find((n) => n.id === activeId) || notes[0] || null;
  }, [notes, activeId]);

  const effectiveActiveId = activeNote?.id || null;

  useEffect(() => {
    if (effectiveActiveId && effectiveActiveId !== activeId) {
      setActiveId(effectiveActiveId);
    }
  }, [effectiveActiveId, activeId]);

  // Persist notes & active selection
  useEffect(() => {
    storeSet(STORAGE_NOTES_KEY, notes);
  }, [notes]);

  // Reload notes live when Git Sync pulls/imports from a repository
  useEffect(() => {
    const onReload = (e) => {
      const freshNotes = e?.detail?.[STORAGE_NOTES_KEY];
      if (Array.isArray(freshNotes) && freshNotes.length > 0) {
        setNotes(freshNotes);
      }
    };
    window.addEventListener('dev-toolbox-workspace-reloaded', onReload);
    return () => window.removeEventListener('dev-toolbox-workspace-reloaded', onReload);
  }, []);

  useEffect(() => {
    if (effectiveActiveId) {
      storeSetString(STORAGE_ACTIVE_KEY, effectiveActiveId);
    }
  }, [effectiveActiveId]);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2000);
  }, []);

  const notesRef = useRef(notes);
  notesRef.current = notes;

  // Sync editor DOM ONLY when switching notes (never on every keystroke)
  useEffect(() => {
    if (!editorRef.current || !effectiveActiveId) return;
    const target = notesRef.current.find((n) => n.id === effectiveActiveId);
    if (!target) return;
    const clean = DOMPurify.sanitize(target.content || '<p><br></p>', SANITIZE_CONFIG);
    editorRef.current.innerHTML = clean;
    // Ensure checkbox DOM checked property matches HTML attribute
    editorRef.current.querySelectorAll('input.nt-checkbox').forEach((cb) => {
      cb.checked = cb.hasAttribute('checked');
    });
  }, [effectiveActiveId]);

  const updateActiveNote = useCallback(
    (patch) => {
      if (!effectiveActiveId) return;
      setNotes((prev) =>
        prev.map((n) =>
          n.id === effectiveActiveId
            ? { ...n, ...patch, updatedAt: Date.now() }
            : n
        )
      );
    },
    [effectiveActiveId]
  );

  const handleCreateNote = useCallback(() => {
    const fresh = createEmptyNote();
    setNotes((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
    setFilterMode('all');
    setSearchQuery('');
    setTimeout(() => {
      editorRef.current?.focus();
    }, 20);
  }, []);

  const handleDuplicateNote = (note, e) => {
    e.stopPropagation();
    const copy = {
      ...note,
      id: uid(),
      title: `${note.title || 'Untitled Note'} (Copy)`,
      pinned: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setNotes((prev) => [copy, ...prev]);
    setActiveId(copy.id);
    showToast('Note duplicated');
  };

  const handleDeleteNote = (id, e) => {
    if (e) e.stopPropagation();
    setNotes((prev) => {
      const remaining = prev.filter((n) => n.id !== id);
      if (remaining.length === 0) {
        const fresh = createEmptyNote();
        setActiveId(fresh.id);
        return [fresh];
      }
      if (effectiveActiveId === id) {
        setActiveId(remaining[0].id);
      }
      return remaining;
    });
    showToast('Note deleted');
  };

  const handleTogglePin = (id, e) => {
    if (e) e.stopPropagation();
    setNotes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n))
    );
  };

  // Wire Electron File -> New menu shortcut
  useEffect(() => {
    if (window.electronAPI?.onMenuNew) {
      window.electronAPI.onMenuNew(() => handleCreateNote());
      return () => {
        window.electronAPI.removeAllListeners('menu-new');
      };
    }
  }, [handleCreateNote]);

  // Save/restore selection range for dropdown interactions
  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (savedRangeRef.current && sel) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  };

  const getClosestTag = (node, tagNames) => {
    let cur = node?.nodeType === 3 ? node.parentElement : node;
    while (cur && cur !== editorRef.current) {
      if (tagNames.includes(cur.tagName?.toLowerCase())) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  };

  const syncContentFromDom = useCallback(() => {
    if (!editorRef.current) return;
    // Sync checkbox checked state into HTML attribute so innerHTML preserves it
    editorRef.current.querySelectorAll('input.nt-checkbox').forEach((cb) => {
      if (cb.checked) cb.setAttribute('checked', '');
      else cb.removeAttribute('checked');
    });
    const html = DOMPurify.sanitize(editorRef.current.innerHTML, SANITIZE_CONFIG);
    updateActiveNote({ content: html });
  }, [updateActiveNote]);

  const refreshFormatState = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || !sel.anchorNode || !editorRef.current?.contains(sel.anchorNode)) {
      return;
    }
    saveSelection();

    const headingEl = getClosestTag(sel.anchorNode, ['h1', 'h2', 'h3', 'h4', 'p']);
    const blockquoteEl = getClosestTag(sel.anchorNode, ['blockquote']);
    const preEl = getClosestTag(sel.anchorNode, ['pre']);
    const codeEl = !preEl ? getClosestTag(sel.anchorNode, ['code']) : null;
    const checklistEl = getClosestTag(sel.anchorNode, ['ul'])?.classList.contains('nt-checklist');

    const safeQuery = (cmd) => {
      try {
        return document.queryCommandState(cmd);
      } catch {
        return false;
      }
    };

    setActiveFormats({
      bold: safeQuery('bold'),
      italic: safeQuery('italic'),
      underline: safeQuery('underline'),
      strikeThrough: safeQuery('strikeThrough'),
      unorderedList: safeQuery('insertUnorderedList') && !checklistEl,
      orderedList: safeQuery('insertOrderedList'),
      blockquote: Boolean(blockquoteEl),
      codeBlock: Boolean(preEl),
      inlineCode: Boolean(codeEl),
      checklist: Boolean(checklistEl),
      block: headingEl ? headingEl.tagName.toLowerCase() : 'p',
    });
  }, []);

  useEffect(() => {
    document.addEventListener('selectionchange', refreshFormatState);
    return () => document.removeEventListener('selectionchange', refreshFormatState);
  }, [refreshFormatState]);

  const execCommand = (cmd, value = null) => {
    restoreSelection();
    document.execCommand(cmd, false, value);
    syncContentFromDom();
    refreshFormatState();
  };

  const applyHeading = (tag) => {
    restoreSelection();
    document.execCommand('formatBlock', false, `<${tag}>`);
    syncContentFromDom();
    refreshFormatState();
  };

  const toggleBlockquote = () => {
    restoreSelection();
    const sel = window.getSelection();
    const bq = sel ? getClosestTag(sel.anchorNode, ['blockquote']) : null;
    if (bq) {
      document.execCommand('formatBlock', false, '<p>');
    } else {
      document.execCommand('formatBlock', false, '<blockquote>');
    }
    syncContentFromDom();
    refreshFormatState();
  };

  const toggleInlineCode = () => {
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const existingCode = getClosestTag(sel.anchorNode, ['code']);

    if (existingCode && !getClosestTag(existingCode, ['pre'])) {
      // Unwrap inline code
      const textNode = document.createTextNode(existingCode.textContent || '');
      existingCode.parentNode?.replaceChild(textNode, existingCode);
      const nextRange = document.createRange();
      nextRange.selectNodeContents(textNode);
      nextRange.collapse(false);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    } else {
      const selectedText = range.toString() || 'code';
      const codeEl = document.createElement('code');
      codeEl.className = 'nt-inline-code';
      codeEl.textContent = selectedText;
      range.deleteContents();
      range.insertNode(codeEl);

      // Insert trailing space so user can keep typing normally
      const spacer = document.createTextNode('\u00A0');
      codeEl.parentNode?.insertBefore(spacer, codeEl.nextSibling);
      const nextRange = document.createRange();
      nextRange.setStartAfter(spacer);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }
    syncContentFromDom();
    refreshFormatState();
  };

  const insertCodeBlock = () => {
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const existingPre = getClosestTag(sel.anchorNode, ['pre']);
    if (existingPre) {
      // Convert code block back to paragraph
      const p = document.createElement('p');
      p.textContent = existingPre.textContent || '';
      existingPre.parentNode?.replaceChild(p, existingPre);
      syncContentFromDom();
      refreshFormatState();
      return;
    }

    const range = sel.getRangeAt(0);
    const selectedText = range.toString() || '// Write code here...';
    const pre = document.createElement('pre');
    pre.className = 'nt-code-block';
    const code = document.createElement('code');
    code.textContent = selectedText;
    pre.appendChild(code);

    const trailingP = document.createElement('p');
    trailingP.innerHTML = '<br>';

    range.deleteContents();
    range.insertNode(trailingP);
    range.insertNode(pre);

    const nextRange = document.createRange();
    nextRange.selectNodeContents(code);
    sel.removeAllRanges();
    sel.addRange(nextRange);

    syncContentFromDom();
    refreshFormatState();
  };

  const createChecklistLi = (text = '') => {
    const li = document.createElement('li');
    li.className = 'nt-check-item';
    li.setAttribute('data-checked', 'false');

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'nt-checkbox';
    cb.setAttribute('contenteditable', 'false');

    const span = document.createElement('span');
    span.textContent = text || '\u200B';

    li.appendChild(cb);
    li.appendChild(span);
    return { li, span };
  };

  const insertChecklist = () => {
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    const selectedText = range.toString().trim();
    const ul = document.createElement('ul');
    ul.className = 'nt-checklist';

    const lines = selectedText ? selectedText.split(/\r?\n/).filter(Boolean) : [''];
    let lastSpan = null;
    lines.forEach((line) => {
      const { li, span } = createChecklistLi(line);
      ul.appendChild(li);
      lastSpan = span;
    });

    range.deleteContents();
    range.insertNode(ul);

    if (lastSpan) {
      const nextRange = document.createRange();
      nextRange.selectNodeContents(lastSpan);
      nextRange.collapse(false);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }

    syncContentFromDom();
    refreshFormatState();
  };

  const insertDivider = () => {
    restoreSelection();
    document.execCommand('insertHTML', false, '<hr class="nt-hr" /><p><br></p>');
    syncContentFromDom();
  };

  // Interactive checkbox toggling inside contentEditable
  const handleEditorClick = (e) => {
    if (e.target && e.target.classList?.contains('nt-checkbox')) {
      const cb = e.target;
      const li = cb.closest('li.nt-check-item');
      if (cb.checked) {
        cb.setAttribute('checked', '');
        li?.setAttribute('data-checked', 'true');
      } else {
        cb.removeAttribute('checked');
        li?.setAttribute('data-checked', 'false');
      }
      syncContentFromDom();
    }
  };

  // Keyboard ergonomics inside editor (Tab in code block, Enter in checklist, Cmd+Shift+X strike)
  const handleEditorKeyDown = (e) => {
    const mod = e.metaKey || e.ctrlKey;

    if (mod && e.shiftKey && e.key.toLowerCase() === 'x') {
      e.preventDefault();
      execCommand('strikeThrough');
      return;
    }

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    // Tab inside code block inserts 2 spaces
    if (e.key === 'Tab') {
      const pre = getClosestTag(sel.anchorNode, ['pre']);
      if (pre) {
        e.preventDefault();
        document.execCommand('insertText', false, '  ');
        syncContentFromDom();
        return;
      }
    }

    // Enter inside checklist item creates a clean next item (or exits if empty)
    if (e.key === 'Enter') {
      const li = getClosestTag(sel.anchorNode, ['li']);
      if (li && li.classList.contains('nt-check-item')) {
        e.preventDefault();
        const spanText = (li.querySelector('span')?.textContent || '').replace(/\u200B/g, '').trim();
        const ul = li.parentElement;

        if (!spanText) {
          // Exit checklist on Enter in an empty item
          const p = document.createElement('p');
          p.innerHTML = '<br>';
          if (ul && ul.parentNode) {
            ul.parentNode.insertBefore(p, ul.nextSibling);
            li.remove();
            if (ul.children.length === 0) ul.remove();
          }
          const nextRange = document.createRange();
          nextRange.setStart(p, 0);
          nextRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        } else {
          const { li: newLi, span: newSpan } = createChecklistLi('');
          li.parentNode?.insertBefore(newLi, li.nextSibling);
          const nextRange = document.createRange();
          nextRange.selectNodeContents(newSpan);
          nextRange.collapse(false);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        }
        syncContentFromDom();
      }
    }
  };

  // Resizable left notes list
  const onResizerMouseDown = (e) => {
    e.preventDefault();
    isResizingRef.current = true;
    const startX = e.clientX;
    const startW = sidebarWidth;
    let latestW = startW;

    const onMove = (ev) => {
      if (!isResizingRef.current) return;
      latestW = Math.max(210, Math.min(400, startW + (ev.clientX - startX)));
      setSidebarWidth(latestW);
    };

    const onUp = () => {
      isResizingRef.current = false;
      storeSetString(STORAGE_SIDEBAR_KEY, String(latestW));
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

  const copyPlainText = () => {
    if (!activeNote) return;
    const text = `${activeNote.title}\n\n${stripHtml(activeNote.content)}`;
    navigator.clipboard.writeText(text);
    showToast('Copied note text');
  };

  const exportNoteHtml = () => {
    if (!activeNote) return;
    const escapeHtml = (str) =>
      String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const safeTitle = escapeHtml(activeNote.title || 'Untitled Note');
    const fontCss =
      FONT_FAMILIES.find((f) => f.id === activeNote.fontFamily)?.css || FONT_FAMILIES[0].css;
    const safeBody = DOMPurify.sanitize(activeNote.content, SANITIZE_CONFIG);
    const fullDoc = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle}</title>
  <style>
    body { font-family: ${fontCss}; font-size: ${activeNote.fontSize || 15}px; max-width: 820px; margin: 40px auto; padding: 0 24px; line-height: 1.7; color: #1e293b; }
    pre { background: #0f172a; color: #e2e8f0; padding: 14px 16px; border-radius: 8px; overflow-x: auto; }
    code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-family: Menlo, monospace; font-size: 0.9em; }
    pre code { background: transparent; padding: 0; }
    blockquote { border-left: 3px solid #e8955f; margin: 16px 0; padding: 6px 16px; color: #475569; background: #fff7ed; }
    ul.nt-checklist { list-style: none; padding-left: 0; }
    li.nt-check-item { display: flex; align-items: center; gap: 8px; margin: 6px 0; }
    li.nt-check-item[data-checked="true"] span { text-decoration: line-through; opacity: 0.6; }
  </style>
</head>
<body>
  <h1>${safeTitle}</h1>
  ${safeBody}
</body>
</html>`;

    const blob = new Blob([fullDoc], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(activeNote.title || 'note').replace(/[^a-z0-9-_]+/gi, '_').toLowerCase()}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Exported HTML');
  };

  // Filtered & sorted notes (pinned first, then newest updated)
  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes
      .filter((n) => {
        if (filterMode === 'pinned' && !n.pinned) return false;
        if (!q) return true;
        return (
          (n.title || '').toLowerCase().includes(q) ||
          stripHtml(n.content).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
  }, [notes, searchQuery, filterMode]);

  const activeWordStats = useMemo(() => {
    const plain = stripHtml(activeNote?.content || '');
    const words = plain ? plain.split(/\s+/).length : 0;
    return { words, chars: plain.length };
  }, [activeNote?.content]);

  const currentFontCss =
    FONT_FAMILIES.find((f) => f.id === (activeNote?.fontFamily || 'sans'))?.css ||
    FONT_FAMILIES[0].css;

  const currentFontSize = activeNote?.fontSize || 15;

  return (
    <div className="nt-workspace">
      {/* ═══ LEFT NOTES LIST SIDEBAR ═══ */}
      {sidebarOpen && (
        <>
          <aside
            className="nt-sidebar"
            style={{ width: sidebarWidth, minWidth: sidebarWidth }}
          >
            <div className="nt-sb-header">
              <div className="nt-sb-title-row">
                <span className="nt-sb-title">Notes</span>
                <span className="nt-sb-count">{notes.length}</span>
              </div>
              <button
                type="button"
                className="nt-new-btn"
                onClick={handleCreateNote}
                title="Create new note"
              >
                + New
              </button>
            </div>

            <div className="nt-sb-search-wrap">
              <input
                type="text"
                className="nt-sb-search"
                placeholder="Search notes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="nt-sb-search-clear"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </div>

            <div className="nt-sb-filters">
              <button
                type="button"
                className={`nt-filter-pill ${filterMode === 'all' ? 'active' : ''}`}
                onClick={() => setFilterMode('all')}
              >
                All ({notes.length})
              </button>
              <button
                type="button"
                className={`nt-filter-pill ${filterMode === 'pinned' ? 'active' : ''}`}
                onClick={() => setFilterMode('pinned')}
              >
                Pinned ({notes.filter((n) => n.pinned).length})
              </button>
            </div>

            <div className="nt-list" role="listbox" aria-label="Notes list">
              {filteredNotes.length === 0 ? (
                <div className="nt-list-empty">
                  {searchQuery ? 'No matching notes' : 'No pinned notes yet'}
                </div>
              ) : (
                filteredNotes.map((note) => {
                  const preview = stripHtml(note.content) || 'Empty note...';
                  const isActive = note.id === effectiveActiveId;
                  return (
                    <div
                      key={note.id}
                      role="option"
                      aria-selected={isActive}
                      className={`nt-item ${isActive ? 'nt-item--active' : ''}`}
                      onClick={() => setActiveId(note.id)}
                    >
                      <div className="nt-item-top">
                        <span className="nt-item-title">
                          {note.pinned && <span className="nt-pin-dot" title="Pinned">★</span>}
                          {note.title || 'Untitled Note'}
                        </span>
                        <div className="nt-item-actions">
                          <button
                            type="button"
                            className={`nt-item-act ${note.pinned ? 'nt-item-act--pinned' : ''}`}
                            onClick={(e) => handleTogglePin(note.id, e)}
                            title={note.pinned ? 'Unpin note' : 'Pin note'}
                          >
                            ★
                          </button>
                          <button
                            type="button"
                            className="nt-item-act"
                            onClick={(e) => handleDuplicateNote(note, e)}
                            title="Duplicate note"
                          >
                            ⧉
                          </button>
                          <button
                            type="button"
                            className="nt-item-act nt-item-act--del"
                            onClick={(e) => handleDeleteNote(note.id, e)}
                            title="Delete note"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                      <div className="nt-item-preview">{preview}</div>
                      <div className="nt-item-meta">{formatRelativeTime(note.updatedAt)}</div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="apt-sb-footer">
              <button
                type="button"
                className="apt-sb-footer-btn"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent('dev-toolbox-open-settings', { detail: { tab: 'themes' } })
                  )
                }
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

          <div
            className="nt-resizer"
            onMouseDown={onResizerMouseDown}
            title="Drag to resize notes list"
          />
        </>
      )}

      {/* ═══ RIGHT NOTE EDITOR PAGE ═══ */}
      <section className="nt-main">
        {/* Rich Formatting Toolbar */}
        <div className="nt-toolbar" role="toolbar" aria-label="Text formatting">
          <div className="nt-tb-group">
            <button
              type="button"
              className={`nt-tb-btn ${sidebarOpen ? 'active' : ''}`}
              onClick={() => setSidebarOpen((o) => !o)}
              title={sidebarOpen ? 'Hide notes list' : 'Show notes list'}
            >
              ☰
            </button>
          </div>

          <div className="nt-tb-sep" />

          {/* Heading selector */}
          <div className="nt-tb-group">
            <select
              aria-label="Heading level"
              className="nt-tb-select"
              value={activeFormats.block}
              onChange={(e) => applyHeading(e.target.value)}
            >
              {HEADING_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {/* Font Family */}
            <select
              aria-label="Font family"
              className="nt-tb-select"
              value={activeNote?.fontFamily || 'sans'}
              onChange={(e) => updateActiveNote({ fontFamily: e.target.value })}
            >
              {FONT_FAMILIES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>

            {/* Font Size */}
            <select
              aria-label="Font size"
              className="nt-tb-select nt-tb-select--sm"
              value={currentFontSize}
              onChange={(e) => updateActiveNote({ fontSize: Number(e.target.value) })}
            >
              {FONT_SIZES.map((sz) => (
                <option key={sz} value={sz}>
                  {sz}px
                </option>
              ))}
            </select>
          </div>

          <div className="nt-tb-sep" />

          {/* Inline styling: Bold, Italic, Underline, Strikethrough */}
          <div className="nt-tb-group">
            <button
              type="button"
              className={`nt-tb-btn ${activeFormats.bold ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCommand('bold')}
              title="Bold (⌘B)"
            >
              <strong>B</strong>
            </button>
            <button
              type="button"
              className={`nt-tb-btn ${activeFormats.italic ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCommand('italic')}
              title="Italic (⌘I)"
            >
              <em>I</em>
            </button>
            <button
              type="button"
              className={`nt-tb-btn ${activeFormats.underline ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCommand('underline')}
              title="Underline (⌘U)"
            >
              <u>U</u>
            </button>
            <button
              type="button"
              className={`nt-tb-btn ${activeFormats.strikeThrough ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCommand('strikeThrough')}
              title="Strikethrough (⌘⇧X)"
            >
              <s>S</s>
            </button>
          </div>

          <div className="nt-tb-sep" />

          {/* Lists & Checklist */}
          <div className="nt-tb-group">
            <button
              type="button"
              className={`nt-tb-btn ${activeFormats.unorderedList ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCommand('insertUnorderedList')}
              title="Bulleted list"
            >
              • List
            </button>
            <button
              type="button"
              className={`nt-tb-btn ${activeFormats.orderedList ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCommand('insertOrderedList')}
              title="Numbered list"
            >
              1. List
            </button>
            <button
              type="button"
              className={`nt-tb-btn ${activeFormats.checklist ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={insertChecklist}
              title="Checklist"
            >
              ☑ Check
            </button>
          </div>

          <div className="nt-tb-sep" />

          {/* Code, Code Block, Quote, Divider, Clear */}
          <div className="nt-tb-group">
            <button
              type="button"
              className={`nt-tb-btn nt-tb-btn--mono ${activeFormats.inlineCode ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggleInlineCode}
              title="Inline code"
            >
              {'</>'}
            </button>
            <button
              type="button"
              className={`nt-tb-btn ${activeFormats.codeBlock ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={insertCodeBlock}
              title="Code block"
            >
              Code Block
            </button>
            <button
              type="button"
              className={`nt-tb-btn ${activeFormats.blockquote ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggleBlockquote}
              title="Blockquote"
            >
              ❝ Quote
            </button>
            <button
              type="button"
              className="nt-tb-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={insertDivider}
              title="Insert divider"
            >
              ―
            </button>
            <button
              type="button"
              className="nt-tb-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCommand('removeFormat')}
              title="Clear formatting"
            >
              Tx
            </button>
          </div>

          <div className="nt-tb-spacer" />

          {/* Right page actions */}
          <div className="nt-tb-group">
            <button
              type="button"
              className="nt-tb-btn"
              onClick={copyPlainText}
              title="Copy note text"
            >
              Copy
            </button>
            <button
              type="button"
              className="nt-tb-btn"
              onClick={exportNoteHtml}
              title="Export note as HTML"
            >
              Export
            </button>
          </div>
        </div>

        {/* Spacious Writing Canvas */}
        {activeNote && (
          <div className="nt-page-scroll">
            <div className="nt-page">
              <div className="nt-page-meta">
                <span>Updated {formatRelativeTime(activeNote.updatedAt)}</span>
                <span>·</span>
                <span>
                  {activeWordStats.words} {activeWordStats.words === 1 ? 'word' : 'words'}
                </span>
                <span>·</span>
                <span>{activeWordStats.chars} chars</span>
                <button
                  type="button"
                  className={`nt-meta-pin ${activeNote.pinned ? 'active' : ''}`}
                  onClick={() => handleTogglePin(activeNote.id)}
                >
                  {activeNote.pinned ? '★ Pinned' : '☆ Pin'}
                </button>
              </div>

              <input
                type="text"
                className="nt-title-input"
                aria-label="Note title"
                placeholder="Note title..."
                value={activeNote.title}
                style={{ fontFamily: currentFontCss }}
                onChange={(e) => updateActiveNote({ title: e.target.value })}
              />

              <div
                ref={editorRef}
                className="nt-editor"
                contentEditable
                suppressContentEditableWarning
                role="textbox"
                aria-multiline="true"
                aria-label="Note content"
                data-placeholder="Start writing your note..."
                style={{
                  fontFamily: currentFontCss,
                  fontSize: `${currentFontSize}px`,
                }}
                onInput={syncContentFromDom}
                onClick={handleEditorClick}
                onKeyDown={handleEditorKeyDown}
                onKeyUp={refreshFormatState}
                onMouseUp={refreshFormatState}
                onBlur={saveSelection}
              />
            </div>
          </div>
        )}
      </section>

      {toast && (
        <div className="nt-toast">
          <span className="nt-toast-check">✓</span>
          {toast}
        </div>
      )}
    </div>
  );
};

export default Notes;
