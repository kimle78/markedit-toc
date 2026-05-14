// MarkEdit TOC sidebar — true left sidebar (not floating).
// Drop in ~/Library/Containers/app.cyan.markedit/Data/Documents/scripts/

(function () {
  if (window.__meTocLoaded) return;
  window.__meTocLoaded = true;

  const STORAGE_WIDTH = 'me-toc-width';
  const STORAGE_VISIBLE = 'me-toc-visible';
  const STORAGE_COLLAPSED = 'me-toc-collapsed-v1';
  const MIN_W = 160;
  const MAX_W = 600;

  const ME = window.MarkEdit;
  if (!ME) return;
  const { EditorView } = ME.codemirror.view;

  // The wrap sits where the cm-editor used to be in <body>. It must work
  // both as a normal block (plain edit mode) AND as a grid item when
  // markedit-preview adds .markdown-container to body for side-by-side mode.
  //   - height: 100vh covers the edit-only case (body isn't grid).
  //   - In side-by-side, grid stretches the wrap to its row anyway, but
  //     keeping it explicit gives flex children a definite height.
  //   - min-width: 0 lets the editor shrink to make room for the sidebar.
  const css = `
    #me-toc-wrap { display: flex; flex-direction: row; height: 100vh; min-width: 0; min-height: 0; }
    #me-toc-wrap > .cm-editor { flex: 1 1 0; min-width: 0; height: 100%; }
    #me-toc {
      flex: 0 0 auto;
      overflow: auto;
      box-sizing: border-box;
      padding: 8px 0 8px 0;
      font: 13px -apple-system, BlinkMacSystemFont, sans-serif;
      background: var(--me-toc-bg, rgba(127,127,127,0.06));
      border-right: 1px solid rgba(127,127,127,0.2);
      user-select: none;
      -webkit-user-select: none;
    }
    #me-toc-handle {
      flex: 0 0 4px;
      cursor: col-resize;
      background: transparent;
    }
    #me-toc-handle:hover, #me-toc-handle.dragging { background: rgba(0,122,255,0.4); }
    #me-toc .me-toc-header {
      font-weight: 600; opacity: 0.6; padding: 4px 8px 8px 12px;
      text-transform: uppercase; letter-spacing: 0.05em; font-size: 10px;
    }
    #me-toc ul { list-style: none; margin: 0; padding: 0; }
    #me-toc .me-toc-row {
      display: flex; align-items: center;
      padding: 3px 8px 3px 0;
      cursor: pointer;
      border-radius: 4px;
      white-space: nowrap;
    }
    #me-toc .me-toc-row:hover { background: rgba(0,122,255,0.12); }
    #me-toc .me-toc-row.active { background: rgba(0,122,255,0.18); }
    #me-toc .me-toc-chevron {
      flex: 0 0 18px;
      width: 18px; height: 18px;
      display: inline-flex; align-items: center; justify-content: center;
      transition: transform 0.12s ease;
      opacity: 0.85;
      cursor: pointer;
      font-size: 12px;
      font-weight: 700;
      border-radius: 3px;
    }
    #me-toc .me-toc-chevron:hover { background: rgba(0,122,255,0.25); opacity: 1; }
    #me-toc .me-toc-chevron.empty { opacity: 0; pointer-events: none; }
    #me-toc .me-toc-chevron.collapsed { transform: rotate(-90deg); }
    #me-toc .me-toc-label {
      flex: 1 1 auto;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #me-toc .me-toc-empty { opacity: 0.5; padding: 8px 12px; font-style: italic; }

    /* Coexist with markedit-preview's full-window overlay in Preview-only mode.
       The overlay sets position:absolute; inset:0; z-index:10000 — so it hides
       the TOC. Shift its left edge to leave room for our sidebar. */
    .markdown-body.overlay { left: var(--me-toc-offset, 0px) !important; }
  `;
  const styleEl = document.createElement('style');
  styleEl.textContent = css;
  document.head.appendChild(styleEl);

  let sidebar, handle, listEl, view, wrap;
  let visible = JSON.parse(localStorage.getItem(STORAGE_VISIBLE) ?? 'true');
  let width = parseInt(localStorage.getItem(STORAGE_WIDTH) ?? '260', 10);
  let headings = [];
  let collapsed = new Set(JSON.parse(localStorage.getItem(STORAGE_COLLAPSED) ?? '[]'));
  let refreshTimer = 0;

  // Direct line scan: avoids races with lezer's incremental parser, which
  // may not have parsed the entire doc by the time we run on initial load.
  // Recognizes ATX headings (# .. ######) and Setext (=== / ---).
  // Skips fenced code blocks (``` and ~~~) and HTML blocks.
  function buildHeadings(state) {
    const out = [];
    const doc = state.doc;
    const lineCount = doc.lines;
    let inFence = false;
    let fenceMarker = '';

    for (let i = 1; i <= lineCount; i++) {
      const line = doc.line(i);
      const text = line.text;

      // Track fenced code blocks
      const fenceOpen = text.match(/^(\s{0,3})(`{3,}|~{3,})/);
      if (fenceOpen) {
        const marker = fenceOpen[2][0];
        if (!inFence) {
          inFence = true;
          fenceMarker = marker;
        } else if (marker === fenceMarker) {
          inFence = false;
          fenceMarker = '';
        }
        continue;
      }
      if (inFence) continue;

      // ATX
      const atx = text.match(/^(\s{0,3})(#{1,6})(\s+(.*?))?\s*#*\s*$/);
      if (atx && atx[2]) {
        const level = atx[2].length;
        const label = (atx[4] ?? '').trim();
        out.push({
          level,
          text: label || '(untitled)',
          from: line.from,
        });
        continue;
      }

      // Setext: previous non-empty line + === or ---
      const setext = text.match(/^(\s{0,3})(=+|-+)\s*$/);
      if (setext && i > 1) {
        const prev = doc.line(i - 1).text;
        if (prev.trim().length > 0 && !prev.match(/^(\s{0,3})(#{1,6})/)) {
          out.push({
            level: setext[2][0] === '=' ? 1 : 2,
            text: prev.trim(),
            from: doc.line(i - 1).from,
          });
        }
      }
    }
    return out;
  }

  // Build a tree using level hierarchy: each heading's parent is the
  // nearest preceding heading with a strictly smaller level.
  function buildTree(flat) {
    const nodes = flat.map((h, i) => ({ ...h, idx: i, children: [] }));
    const root = { idx: -1, level: 0, children: [] };
    const stack = [root];
    for (const node of nodes) {
      while (stack.length > 1 && stack[stack.length - 1].level >= node.level) {
        stack.pop();
      }
      stack[stack.length - 1].children.push(node);
      stack.push(node);
    }
    return root;
  }

  function nodeKey(node) {
    return node.level + ':' + node.from + ':' + node.text;
  }

  function render() {
    if (!listEl) return;
    listEl.replaceChildren();
    if (headings.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'me-toc-empty';
      empty.textContent = 'No headings';
      listEl.appendChild(empty);
      return;
    }
    const tree = buildTree(headings);
    const ul = document.createElement('ul');
    renderChildren(tree.children, ul, 0);
    listEl.appendChild(ul);
    highlightActive();
  }

  function renderChildren(children, parentUl, depth) {
    for (const node of children) {
      const li = document.createElement('li');
      const row = document.createElement('div');
      row.className = 'me-toc-row';
      row.dataset.idx = String(node.idx);
      row.style.paddingLeft = (4 + depth * 14) + 'px';

      const chevron = document.createElement('span');
      chevron.className = 'me-toc-chevron';
      const hasKids = node.children.length > 0;
      const key = nodeKey(node);
      const isCollapsed = collapsed.has(key);
      if (!hasKids) {
        chevron.classList.add('empty');
      } else if (isCollapsed) {
        chevron.classList.add('collapsed');
      }
      chevron.textContent = '▾'; // ▾
      chevron.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!hasKids) return;
        if (collapsed.has(key)) collapsed.delete(key);
        else collapsed.add(key);
        localStorage.setItem(STORAGE_COLLAPSED, JSON.stringify([...collapsed]));
        render();
      });

      const label = document.createElement('span');
      label.className = 'me-toc-label';
      label.textContent = node.text;
      label.title = node.text;

      row.appendChild(chevron);
      row.appendChild(label);
      row.addEventListener('click', () => jumpTo(node.from));

      li.appendChild(row);

      if (hasKids && !isCollapsed) {
        const childUl = document.createElement('ul');
        renderChildren(node.children, childUl, depth + 1);
        li.appendChild(childUl);
      }
      parentUl.appendChild(li);
    }
  }

  function jumpTo(pos) {
    view.dispatch({
      selection: { anchor: pos, head: pos },
      effects: EditorView.scrollIntoView(pos, { y: 'start' }),
    });
    view.focus();
  }

  function highlightActive() {
    if (!view || !listEl || headings.length === 0) return;
    const head = view.state.selection.main.head;
    let idx = -1;
    for (let i = 0; i < headings.length; i++) {
      if (headings[i].from <= head) idx = i;
      else break;
    }
    listEl.querySelectorAll('.me-toc-row').forEach((row) => {
      row.classList.toggle('active', Number(row.dataset.idx) === idx);
    });
  }

  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      headings = buildHeadings(view.state);
      render();
    }, 150);
  }

  function applyWidth() {
    if (!sidebar) return;
    sidebar.style.width = width + 'px';
    sidebar.style.flexBasis = width + 'px';
    updateOverlayOffset();
  }

  function applyVisibility() {
    if (!sidebar || !handle) return;
    sidebar.style.display = visible ? '' : 'none';
    handle.style.display = visible ? '' : 'none';
    updateOverlayOffset();
  }

  // Width the preview overlay must avoid (sidebar + 4px handle).
  function updateOverlayOffset() {
    const offset = visible ? (width + 4) : 0;
    document.documentElement.style.setProperty('--me-toc-offset', offset + 'px');
  }

  function setupResize() {
    let startX = 0, startW = 0;
    handle.addEventListener('mousedown', (e) => {
      startX = e.clientX;
      startW = width;
      handle.classList.add('dragging');
      e.preventDefault();
      const onMove = (ev) => {
        let next = startW + (ev.clientX - startX);
        next = Math.max(MIN_W, Math.min(MAX_W, next));
        width = next;
        applyWidth();
      };
      const onUp = () => {
        handle.classList.remove('dragging');
        localStorage.setItem(STORAGE_WIDTH, String(width));
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }

  function buildSidebar() {
    sidebar = document.createElement('aside');
    sidebar.id = 'me-toc';
    const header = document.createElement('div');
    header.className = 'me-toc-header';
    header.textContent = 'Outline';
    listEl = document.createElement('div');
    sidebar.appendChild(header);
    sidebar.appendChild(listEl);
    handle = document.createElement('div');
    handle.id = 'me-toc-handle';
  }

  function mount() {
    const editorEl = view.dom;
    const parent = editorEl.parentElement;
    if (!parent) return;
    wrap = document.createElement('div');
    wrap.id = 'me-toc-wrap';
    parent.insertBefore(wrap, editorEl);
    wrap.appendChild(sidebar);
    wrap.appendChild(handle);
    wrap.appendChild(editorEl);
    applyWidth();
    applyVisibility();
  }

  function setVisible(v) {
    visible = v;
    localStorage.setItem(STORAGE_VISIBLE, JSON.stringify(visible));
    applyVisibility();
  }

  ME.addExtension(
    EditorView.updateListener.of((u) => {
      if (u.docChanged) scheduleRefresh();
      if (u.selectionSet) highlightActive();
    })
  );

  ME.addMainMenuItem({
    title: 'Toggle Outline Sidebar',
    icon: 'sidebar.left',
    key: 'o',
    modifiers: ['Command', 'Control'],
    action: () => setVisible(!visible),
    state: () => ({ isSelected: visible }),
  });

  ME.onEditorReady((v) => {
    view = v;
    buildSidebar();
    setupResize();
    mount();
    headings = buildHeadings(view.state);
    render();
  });
})();
