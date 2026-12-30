/** WorkBuddy host adapter: replaces DSH slots / remote / module loader with a local HTTP bridge. */
(function () {
  const React = window.React;
  const ReactDOM = window.ReactDOM;
  const entry = window.__LW_ENTRY__;
  if (!React || !ReactDOM || !entry?.factory) {
    document.getElementById('root').textContent = '界面资源未加载完整，请确认已执行 npm run build。';
    return;
  }
  const require = (id) => {
    if (id === 'react') return React;
    throw new Error('WorkBuddy 宿主不提供模块：' + id);
  };
  const plugin = entry.factory(require);
  const registered = { main: null, sidebar: [] };
  let activeSlot = null;

  const ctx = {
    effect(fn, label) {
      try { return fn() ?? (() => {}); }
      catch (err) { console.error('[three-podium-workbuddy]', label, err); return () => {}; }
    },
    slots: {
      inject(slot, fn) {
        const prev = activeSlot;
        activeSlot = slot;
        try { return fn(); } finally { activeSlot = prev; }
      },
      register(meta, Component) {
        if (activeSlot === 'main' || meta?.name === 'main') registered.main = Component;
        else if (activeSlot === 'sidebar.panellist' || meta?.name === 'sidebar.panellist') registered.sidebar.push({ meta, Component });
        return Component;
      },
    },
    uiSession: {
      adapter: {
        current: {
          getSnapshot: () => ({ id: 'workbuddy-local' }),
          subscribe: () => () => {},
        },
      },
    },
    remote: {
      commands: {
        execute: async (_sessionId, line) => {
          const response = await fetch('/api/lesson', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ line }),
          });
          const result = await response.json();
          return { result };
        },
      },
      workspaceFiles: {
        readBytes: async (_sessionId, filePath) => {
          const response = await fetch('/api/workspace/read-bytes?path=' + encodeURIComponent(filePath));
          if (!response.ok) return { value: {} };
          const payload = await response.json();
          return { value: { data: payload.data, mediaType: payload.mediaType } };
        },
      },
    },
  };

  plugin.apply(ctx);
  if (typeof registered.main !== 'function') {
    document.getElementById('root').textContent = '三尺讲台界面未能注册，请检查 dist/client.js。';
    return;
  }
  ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(registered.main));
})();
