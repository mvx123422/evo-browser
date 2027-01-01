const api = window.evoAPI;

const state = {
  workspace: 'personal',
  tabs: [],
  activeTabByWs: { personal: null, work: null, dev: null },
  splitView: false,
  compact: false,
  adblockEnabled: true,
  vpnConnected: false,
  searchEngine: 'https://duckduckgo.com/?q=',
  extensions: [],
  extTab: 'my',
  permissions: {}
};

const $ = (id) => document.getElementById(id);

function uid() {
  return 'tab-' + Math.random().toString(36).slice(2, 9);
}

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  $('toast-stack').appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function normalizeUrl(input) {
  const val = (input || '').trim();
  if (!val) return 'https://duckduckgo.com';
  if (/^https?:\/\//i.test(val)) return val;
  if (/^[a-z0-9-]+(\.[a-z]{2,})(\/.*)?$/i.test(val) && !val.includes(' ')) {
    return 'https://' + val;
  }
  return state.searchEngine + encodeURIComponent(val);
}

function createTab(url = 'https://duckduckgo.com', ws = state.workspace, activate = true) {
  const id = uid();
  const webview = document.createElement('webview');
  webview.id = 'wv-' + id;
  webview.src = url;
  webview.setAttribute('allowpopups', '');

  const tab = { id, url, title: 'Loading...', ws, webview };
  state.tabs.push(tab);

  webview.addEventListener('page-title-updated', (e) => {
    tab.title = e.title || tab.url;
    renderTabs();
  });
  webview.addEventListener('did-navigate', (e) => {
    tab.url = e.url;
    if (state.activeTabByWs[state.workspace] === tab.id) {
      $('omnibox-input').value = e.url;
    }
  });
  webview.addEventListener('did-navigate-in-page', (e) => {
    if (e.isMainFrame) {
      tab.url = e.url;
      if (state.activeTabByWs[state.workspace] === tab.id) {
        $('omnibox-input').value = e.url;
      }
    }
  });

  $('webviews-container').appendChild(webview);

  if (activate) {
    state.activeTabByWs[ws] = id;
  }
  renderAll();
  return tab;
}

function closeTab(id) {
  const idx = state.tabs.findIndex(t => t.id === id);
  if (idx === -1) return;
  const tab = state.tabs[idx];
  tab.webview.remove();
  state.tabs.splice(idx, 1);

  const wsTabs = state.tabs.filter(t => t.ws === tab.ws);
  if (state.activeTabByWs[tab.ws] === id) {
    state.activeTabByWs[tab.ws] = wsTabs[0]?.id || null;
  }
  if (!wsTabs.length && tab.ws === state.workspace) {
    createTab('https://duckduckgo.com', tab.ws, true);
    return;
  }
  renderAll();
}

function getActiveTab() {
  const activeId = state.activeTabByWs[state.workspace];
  return state.tabs.find(t => t.id === activeId) || state.tabs.find(t => t.ws === state.workspace);
}

function renderTabs() {
  const wsTabs = state.tabs.filter(t => t.ws === state.workspace);
  $('workspace-title').textContent = state.workspace.toUpperCase();
  $('tab-count').textContent = wsTabs.length;

  const list = $('tab-list');
  list.innerHTML = '';
  const activeId = state.activeTabByWs[state.workspace];

  wsTabs.forEach(t => {
    const row = document.createElement('div');
    row.className = 'tab-item' + (t.id === activeId ? ' active' : '');
    row.innerHTML = `
      <span class="tab-title">${escapeHtml(t.title)}</span>
      <button class="tab-close" title="Close">✕</button>
    `;
    row.addEventListener('click', () => {
      state.activeTabByWs[state.workspace] = t.id;
      renderAll();
    });
    row.querySelector('.tab-close').addEventListener('click', (e) => {
      e.stopPropagation();
      closeTab(t.id);
    });
    list.appendChild(row);
  });
}

function renderWebviews() {
  const wsTabs = state.tabs.filter(t => t.ws === state.workspace);
  const activeId = state.activeTabByWs[state.workspace];
  const secondaryTab = state.splitView ? wsTabs.find(t => t.id !== activeId) : null;

  state.tabs.forEach(t => {
    const visible = t.id === activeId || (secondaryTab && t.id === secondaryTab.id);
    t.webview.style.display = visible ? 'flex' : 'none';
  });

  const active = getActiveTab();
  if (active && document.activeElement !== $('omnibox-input')) {
    $('omnibox-input').value = active.url;
  }
}

function renderAll() {
  document.body.setAttribute('data-workspace', state.workspace);
  document.querySelectorAll('.ws-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.ws === state.workspace);
  });
  renderTabs();
  renderWebviews();
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// --- EXTENSIONS UI ---
async function refreshExtensions() {
  state.extensions = await api.listExtensions();
  renderExtensionsContent();
}

async function renderExtensionsContent() {
  const container = $('ext-content');
  if (state.extTab === 'my') {
    if (!state.extensions.length) {
      container.innerHTML = `
        <div style="text-align:center; padding: 60px 20px; color: #94a3b8;">
          <div style="font-size: 32px; margin-bottom: 10px;">🧩</div>
          <h3 style="color:#f1f5f9; margin-bottom:6px;">No extensions loaded yet</h3>
          <p style="font-size:12px;">Click <strong>Load unpacked</strong> above to load any Chrome MV3 / WebExtension folder from your computer.</p>
        </div>
      `;
      return;
    }
    container.innerHTML = `<div class="ext-card-grid">` + state.extensions.map(ext => `
      <div class="ext-card">
        <div style="display:flex; justify-content:space-between; gap:8px;">
          <h4>${escapeHtml(ext.name)}</h4>
          <span class="ext-meta">v${escapeHtml(ext.version)}</span>
        </div>
        <p class="ext-meta">${escapeHtml(ext.description || 'Local unpacked extension')}</p>
        <div class="ext-meta" style="word-break:break-all; opacity:0.65;">${escapeHtml(ext.path)}</div>
        <div class="ext-card-footer">
          <span class="compat-badge">${escapeHtml(ext.browserCompat || 'Chromium')}</span>
          <div style="display:flex; gap:6px;">
            <button class="pill-btn" data-toggle-ext="${escapeHtml(ext.id)}" data-next="${!ext.enabled}">
              ${ext.enabled ? 'Disable' : 'Enable'}
            </button>
            <button class="pill-btn" data-remove-ext="${escapeHtml(ext.id)}">Remove</button>
          </div>
        </div>
      </div>
    `).join('') + `</div>`;

    container.querySelectorAll('[data-toggle-ext]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const res = await api.toggleExtension(btn.dataset.toggleExt, btn.dataset.next === 'true');
        if (res.ok) {
          state.extensions = res.list;
          renderExtensionsContent();
          toast('Extension updated');
        } else {
          toast('Error: ' + res.error);
        }
      });
    });
    container.querySelectorAll('[data-remove-ext]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const res = await api.removeExtension(btn.dataset.removeExt);
        if (res.ok) {
          state.extensions = res.list;
          renderExtensionsContent();
          toast('Extension removed');
        }
      });
    });
  } else if (state.extTab === 'perms') {
    const perms = await api.getPermissions();
    const origins = Object.keys(perms);
    container.innerHTML = `
      <h3 style="margin-bottom:8px;">Site permissions</h3>
      <p class="ext-meta" style="margin-bottom:16px;">Camera, microphone, and location requests are blocked by default unless explicitly allowed per origin.</p>
      ${origins.length === 0 ? '<p class="ext-meta">No custom site permission overrides yet.</p>' : origins.map(o => `<div class="ext-card"><strong>${escapeHtml(o)}</strong><span class="ext-meta">${escapeHtml(JSON.stringify(perms[o]))}</span></div>`).join('')}
    `;
  } else {
    container.innerHTML = `
      <h3 style="margin-bottom:12px;">Keyboard shortcuts</h3>
      <div class="ext-card" style="max-width:460px;">
        <div class="row-between" style="padding:6px 0;"><span>New Tab</span><kbd>Ctrl+T</kbd></div>
        <div class="row-between" style="padding:6px 0;"><span>Close Tab</span><kbd>Ctrl+W</kbd></div>
        <div class="row-between" style="padding:6px 0;"><span>Focus Address Bar</span><kbd>Ctrl+L</kbd></div>
        <div class="row-between" style="padding:6px 0;"><span>Toggle Compact Mode</span><kbd>Alt+C</kbd></div>
      </div>
    `;
  }
}

// --- EVENT WIRING ---
$('new-tab-btn').addEventListener('click', () => createTab('https://duckduckgo.com', state.workspace, true));
$('back-btn').addEventListener('click', () => getActiveTab()?.webview.goBack());
$('forward-btn').addEventListener('click', () => getActiveTab()?.webview.goForward());
$('reload-btn').addEventListener('click', () => getActiveTab()?.webview.reload());

$('omnibox-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const url = normalizeUrl(e.target.value);
    const active = getActiveTab();
    if (active) active.webview.loadURL(url);
    e.target.blur();
  }
});

document.querySelectorAll('[data-quick-url]').forEach(btn => {
  btn.addEventListener('click', () => createTab(btn.dataset.quickUrl, state.workspace, true));
});

document.querySelectorAll('.ws-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    state.workspace = btn.dataset.ws;
    if (!state.tabs.some(t => t.ws === state.workspace)) {
      createTab('https://duckduckgo.com', state.workspace, true);
    } else {
      renderAll();
    }
  });
});

function toggleCompact() {
  state.compact = !state.compact;
  $('sidebar').classList.toggle('compact', state.compact);
  $('expand-sidebar-btn').classList.toggle('hidden', !state.compact);
}
$('compact-toggle').addEventListener('click', toggleCompact);
$('expand-sidebar-btn').addEventListener('click', toggleCompact);

$('split-btn').addEventListener('click', () => {
  state.splitView = !state.splitView;
  const wsTabs = state.tabs.filter(t => t.ws === state.workspace);
  if (state.splitView && wsTabs.length < 2) {
    createTab('https://en.wikipedia.org', state.workspace, false);
  }
  renderWebviews();
  toast(state.splitView ? 'Split View enabled' : 'Split View closed');
});

// Shield toggle
$('shield-toggle-btn').addEventListener('click', async () => {
  state.adblockEnabled = !state.adblockEnabled;
  const res = await api.toggleAdblock(state.adblockEnabled);
  $('shield-toggle-btn').classList.toggle('off', !res.enabled);
  toast(res.enabled ? 'Evo Adblocker enabled' : 'Evo Adblocker paused');
});
api.onAdblockCount((count) => {
  $('blocked-count').textContent = count;
});

// Overlays
function closeAllOverlays() {
  $('extensions-overlay').classList.add('hidden');
  $('vpn-overlay').classList.add('hidden');
  $('settings-overlay').classList.add('hidden');
}

$('open-ext-btn').addEventListener('click', () => {
  const open = $('extensions-overlay').classList.contains('hidden');
  closeAllOverlays();
  if (open) {
    $('extensions-overlay').classList.remove('hidden');
    refreshExtensions();
  }
});
$('close-ext-overlay').addEventListener('click', () => $('extensions-overlay').classList.add('hidden'));

$('btn-load-unpacked').addEventListener('click', async () => {
  const res = await api.loadUnpackedExtension();
  if (res.canceled) return;
  if (res.ok) {
    state.extensions = res.list;
    renderExtensionsContent();
    toast(`Loaded ${res.extension.name} v${res.extension.version}`);
  } else {
    toast('Failed: ' + res.error);
  }
});

$('btn-pack-ext').addEventListener('click', async () => {
  const res = await api.packExtension();
  if (res.canceled) return;
  if (res.ok) {
    toast(`Packed ${res.name} v${res.version} (${Math.round(res.bytes / 1024)} KB)`);
  } else {
    toast('Pack failed: ' + res.error);
  }
});

$('btn-update-ext').addEventListener('click', async () => {
  const res = await api.updateAllExtensions();
  if (res.ok) {
    state.extensions = res.list;
    renderExtensionsContent();
    toast(`Reloaded ${res.reloaded} extension(s)`);
  }
});

document.querySelectorAll('.ext-nav-item').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.ext-nav-item').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.extTab = btn.dataset.extTab;
    renderExtensionsContent();
  });
});

document.querySelectorAll('[data-ext-link]').forEach(btn => {
  btn.addEventListener('click', () => api.openExternal(btn.dataset.extLink));
});

// VPN / Proxy Drawer
$('open-vpn-btn').addEventListener('click', () => {
  const open = $('vpn-overlay').classList.contains('hidden');
  closeAllOverlays();
  if (open) $('vpn-overlay').classList.remove('hidden');
});
$('close-vpn-btn').addEventListener('click', () => $('vpn-overlay').classList.add('hidden'));

document.querySelectorAll('[data-proxy]').forEach(btn => {
  btn.addEventListener('click', () => {
    $('vpn-proxy-input').value = btn.dataset.proxy;
  });
});

$('vpn-connect-btn').addEventListener('click', async () => {
  const proxyRules = $('vpn-proxy-input').value.trim();
  const nextState = !state.vpnConnected;
  const res = await api.setProxy({ enabled: nextState, proxyRules });
  if (res.ok) {
    state.vpnConnected = nextState && Boolean(proxyRules);
    $('vpn-dot').classList.toggle('on', state.vpnConnected);
    $('vpn-ring').classList.toggle('connected', state.vpnConnected);
    $('vpn-state-label').textContent = state.vpnConnected ? 'ON' : 'OFF';
    $('vpn-connect-btn').textContent = state.vpnConnected ? 'Disconnect' : 'Connect Proxy / VPN';
    toast(state.vpnConnected ? `Routing via ${proxyRules}` : 'Using direct connection');
  } else {
    toast('VPN error: ' + res.error);
  }
});

// Settings
$('open-settings-btn').addEventListener('click', () => {
  const open = $('settings-overlay').classList.contains('hidden');
  closeAllOverlays();
  if (open) $('settings-overlay').classList.remove('hidden');
});
$('close-settings-btn').addEventListener('click', () => $('settings-overlay').classList.add('hidden'));

document.querySelectorAll('.theme-pick').forEach(btn => {
  btn.addEventListener('click', () => {
    document.body.setAttribute('data-theme', btn.dataset.themePick);
    toast('Theme: ' + btn.dataset.themePick);
  });
});

$('search-engine-select').addEventListener('change', (e) => {
  state.searchEngine = e.target.value;
});

$('check-update-btn').addEventListener('click', async () => {
  const res = await api.checkForUpdates();
  if (res.message) {
    $('updater-status-text').textContent = res.message;
    toast(res.message);
  }
});

api.onUpdaterStatus((status) => {
  $('updater-status-text').textContent = status.message || '';
  if (status.state === 'downloaded') {
    $('update-pill').classList.remove('hidden');
    $('update-pill-text').textContent = `Restart for v${status.version}`;
  }
});

$('update-pill').addEventListener('click', () => api.installUpdate());

// Window controls
$('win-min').addEventListener('click', () => api.minimize());
$('win-max').addEventListener('click', () => api.maximize());
$('win-close').addEventListener('click', () => api.close());

// Shortcuts
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
    e.preventDefault();
    createTab('https://duckduckgo.com', state.workspace, true);
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
    e.preventDefault();
    const active = getActiveTab();
    if (active) closeTab(active.id);
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
    e.preventDefault();
    $('omnibox-input').focus();
    $('omnibox-input').select();
  } else if (e.altKey && e.key.toLowerCase() === 'c') {
    e.preventDefault();
    toggleCompact();
  }
});

// Boot
(async () => {
  const ver = await api.getVersion();
  $('version-badge').textContent = 'v' + ver;
  const ab = await api.getAdblockStatus();
  state.adblockEnabled = ab.enabled;
  $('blocked-count').textContent = ab.count;
  createTab('https://duckduckgo.com', 'personal', true);
})();
