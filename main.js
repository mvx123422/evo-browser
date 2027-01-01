const { app, BrowserWindow, ipcMain, dialog, session, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { autoUpdater } = require('electron-updater');
const { ElectronBlocker } = require('@ghostery/adblocker-electron');
const fetch = require('cross-fetch');
const archiver = require('archiver');

let mainWindow = null;
let blocker = null;
let adblockEnabled = true;
let blockedCount = 0;

const EXT_STORE_PATH = () => path.join(app.getPath('userData'), 'evo-extensions.json');
const PERMS_STORE_PATH = () => path.join(app.getPath('userData'), 'evo-permissions.json');

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    return fallback;
  }
}

function writeJson(filePath, data) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to write JSON:', filePath, err);
  }
}

function readManifestFromFolder(folderPath) {
  const manifestPath = path.join(folderPath, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error('No manifest.json found in the selected folder.');
  }
  const raw = fs.readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(raw);
  if (!manifest.name || !manifest.version) {
    throw new Error('manifest.json must include "name" and "version".');
  }
  return manifest;
}

async function initAdblocker() {
  try {
    blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, {
      path: path.join(app.getPath('userData'), 'adblocker-engine.bin'),
      read: fs.promises.readFile,
      write: fs.promises.writeFile
    });
    if (adblockEnabled) {
      blocker.enableBlockingInSession(session.defaultSession);
    }
    blocker.on('request-blocked', () => {
      blockedCount += 1;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('adblock:count', blockedCount);
      }
    });
  } catch (err) {
    console.warn('Adblocker initialization skipped/failed:', err.message);
  }
}

async function restoreSavedExtensions() {
  const saved = readJson(EXT_STORE_PATH(), []);
  const updated = [];
  for (const ext of saved) {
    if (ext.enabled && fs.existsSync(ext.path)) {
      try {
        const loaded = await session.defaultSession.loadExtension(ext.path, { allowFileAccess: true });
        updated.push({ ...ext, id: loaded.id, name: loaded.name, version: loaded.version });
      } catch (err) {
        console.warn('Failed to reload extension:', ext.path, err.message);
        updated.push({ ...ext, error: err.message });
      }
    } else {
      updated.push(ext);
    }
  }
  writeJson(EXT_STORE_PATH(), updated);
}

function setupPermissions() {
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const prefs = readJson(PERMS_STORE_PATH(), {});
    const origin = details.requestingUrl ? new URL(details.requestingUrl).origin : 'default';
    const siteRule = prefs[origin]?.[permission];
    if (siteRule === 'allow') return callback(true);
    if (siteRule === 'block') return callback(false);
    // Allow standard clipboard/fullscreen by default, deny sensitive devices unless allowed
    if (['fullscreen', 'clipboard-sanitized-write'].includes(permission)) return callback(true);
    callback(false);
  });
}

function setupAutoUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    mainWindow?.webContents.send('updater:status', { state: 'checking', message: 'Checking for updates...' });
  });
  autoUpdater.on('update-available', (info) => {
    mainWindow?.webContents.send('updater:status', {
      state: 'available',
      version: info.version,
      message: `Downloading Evo v${info.version}...`
    });
  });
  autoUpdater.on('update-not-available', () => {
    mainWindow?.webContents.send('updater:status', {
      state: 'latest',
      version: app.getVersion(),
      message: `You are on the latest version (v${app.getVersion()}).`
    });
  });
  autoUpdater.on('download-progress', (prog) => {
    mainWindow?.webContents.send('updater:status', {
      state: 'downloading',
      percent: Math.round(prog.percent || 0),
      message: `Downloading update (${Math.round(prog.percent || 0)}%)...`
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    mainWindow?.webContents.send('updater:status', {
      state: 'downloaded',
      version: info.version,
      message: `Evo v${info.version} is ready! Restart to update.`
    });
  });
  autoUpdater.on('error', (err) => {
    mainWindow?.webContents.send('updater:status', {
      state: 'error',
      message: err?.message || 'Update check unavailable in dev mode.'
    });
  });

  if (app.isPackaged) {
    setTimeout(() => {
      autoUpdater.checkForUpdatesAndNotify().catch(() => {});
    }, 3500);
    setInterval(() => {
      autoUpdater.checkForUpdatesAndNotify().catch(() => {});
    }, 4 * 60 * 60 * 1000);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 880,
    minHeight: 560,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0b0d14',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// --- IPC HANDLERS ---

// Window controls
ipcMain.on('win:minimize', () => mainWindow?.minimize());
ipcMain.on('win:maximize', () => {
  if (!mainWindow) return;
  mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
});
ipcMain.on('win:close', () => mainWindow?.close());

ipcMain.handle('app:version', () => app.getVersion());

// Adblock controls
ipcMain.handle('adblock:get-status', () => ({ enabled: adblockEnabled, count: blockedCount }));
ipcMain.handle('adblock:toggle', async (_e, enable) => {
  adblockEnabled = Boolean(enable);
  if (blocker) {
    if (adblockEnabled) {
      blocker.enableBlockingInSession(session.defaultSession);
    } else {
      blocker.disableBlockingInSession(session.defaultSession);
    }
  }
  return { enabled: adblockEnabled, count: blockedCount };
});

// VPN / Proxy controls (routes Electron defaultSession through a user-supplied HTTP/SOCKS5/WireGuard proxy)
ipcMain.handle('vpn:set-proxy', async (_e, { enabled, proxyRules }) => {
  try {
    if (enabled && proxyRules && proxyRules.trim()) {
      await session.defaultSession.setProxy({ proxyRules: proxyRules.trim() });
      return { ok: true, mode: 'proxy', proxyRules: proxyRules.trim() };
    }
    await session.defaultSession.setProxy({ mode: 'direct' });
    return { ok: true, mode: 'direct', proxyRules: '' };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// Extensions: list
ipcMain.handle('ext:list', () => readJson(EXT_STORE_PATH(), []));

// Extensions: Load unpacked
ipcMain.handle('ext:load-unpacked', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Unpacked Chrome/WebExtension Folder',
    properties: ['openDirectory']
  });
  if (result.canceled || !result.filePaths.length) {
    return { canceled: true };
  }
  const folderPath = result.filePaths[0];
  try {
    const manifest = readManifestFromFolder(folderPath);
    const loaded = await session.defaultSession.loadExtension(folderPath, { allowFileAccess: true });
    const list = readJson(EXT_STORE_PATH(), []);
    const existingIdx = list.findIndex(x => x.path === folderPath || x.id === loaded.id);
    const entry = {
      id: loaded.id,
      name: manifest.name,
      version: manifest.version,
      description: manifest.description || '',
      manifestVersion: manifest.manifest_version || 3,
      permissions: manifest.permissions || [],
      browserCompat: manifest.browser_specific_settings?.gecko ? 'Chrome & Firefox' : 'Chromium MV' + (manifest.manifest_version || 3),
      path: folderPath,
      enabled: true,
      updatedAt: Date.now()
    };
    if (existingIdx >= 0) list[existingIdx] = entry;
    else list.push(entry);
    writeJson(EXT_STORE_PATH(), list);
    return { ok: true, extension: entry, list };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// Extensions: Toggle enable/disable
ipcMain.handle('ext:toggle', async (_e, { id, enabled }) => {
  const list = readJson(EXT_STORE_PATH(), []);
  const item = list.find(x => x.id === id);
  if (!item) return { ok: false, error: 'Extension not found.' };

  try {
    if (enabled) {
      const loaded = await session.defaultSession.loadExtension(item.path, { allowFileAccess: true });
      item.id = loaded.id;
      item.enabled = true;
    } else {
      session.defaultSession.removeExtension(item.id);
      item.enabled = false;
    }
    writeJson(EXT_STORE_PATH(), list);
    return { ok: true, list };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// Extensions: Remove
ipcMain.handle('ext:remove', async (_e, id) => {
  const list = readJson(EXT_STORE_PATH(), []);
  const idx = list.findIndex(x => x.id === id);
  if (idx === -1) return { ok: false, error: 'Extension not found.' };
  try {
    session.defaultSession.removeExtension(id);
  } catch (e) {}
  list.splice(idx, 1);
  writeJson(EXT_STORE_PATH(), list);
  return { ok: true, list };
});

// Extensions: Pack extension (creates a shareable .evoext.zip bundle)
ipcMain.handle('ext:pack', async () => {
  const srcRes = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Extension Folder to Pack',
    properties: ['openDirectory']
  });
  if (srcRes.canceled || !srcRes.filePaths.length) return { canceled: true };
  const folderPath = srcRes.filePaths[0];

  let manifest;
  try {
    manifest = readManifestFromFolder(folderPath);
  } catch (err) {
    return { ok: false, error: err.message };
  }

  const safeName = manifest.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
  const saveRes = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Packed Extension',
    defaultPath: `${safeName}-v${manifest.version}.evoext.zip`,
    filters: [{ name: 'Evo Extension Archive', extensions: ['zip', 'evoext'] }]
  });
  if (saveRes.canceled || !saveRes.filePath) return { canceled: true };

  return new Promise((resolve) => {
    const output = fs.createWriteStream(saveRes.filePath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => {
      resolve({ ok: true, filePath: saveRes.filePath, bytes: archive.pointer(), name: manifest.name, version: manifest.version });
    });
    archive.on('error', (err) => {
      resolve({ ok: false, error: err.message });
    });

    archive.pipe(output);
    archive.directory(folderPath, false);
    archive.finalize();
  });
});

// Extensions: Update (reloads all enabled unpacked extensions from disk)
ipcMain.handle('ext:update-all', async () => {
  const list = readJson(EXT_STORE_PATH(), []);
  let reloaded = 0;
  for (const item of list) {
    if (fs.existsSync(item.path)) {
      try {
        const manifest = readManifestFromFolder(item.path);
        item.name = manifest.name;
        item.version = manifest.version;
        item.description = manifest.description || '';
        item.permissions = manifest.permissions || [];
        item.updatedAt = Date.now();
        if (item.enabled) {
          try { session.defaultSession.removeExtension(item.id); } catch (e) {}
          const loaded = await session.defaultSession.loadExtension(item.path, { allowFileAccess: true });
          item.id = loaded.id;
        }
        reloaded += 1;
      } catch (err) {
        item.error = err.message;
      }
    }
  }
  writeJson(EXT_STORE_PATH(), list);
  return { ok: true, reloaded, list };
});

// Site Permissions
ipcMain.handle('perms:get', () => readJson(PERMS_STORE_PATH(), {}));
ipcMain.handle('perms:set', (_e, perms) => {
  writeJson(PERMS_STORE_PATH(), perms);
  return { ok: true };
});

// Auto-Updater manual trigger
ipcMain.handle('updater:check', async () => {
  if (!app.isPackaged) {
    return { ok: false, message: 'Running in dev mode. Package with npm run build to enable GitHub auto-updates.' };
  }
  try {
    const res = await autoUpdater.checkForUpdates();
    return { ok: true, version: res?.updateInfo?.version || app.getVersion() };
  } catch (err) {
    return { ok: false, message: err.message };
  }
});

ipcMain.on('updater:install', () => {
  autoUpdater.quitAndInstall();
});

ipcMain.on('shell:open-external', (_e, url) => {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
});

app.whenReady().then(async () => {
  setupPermissions();
  await initAdblocker();
  await restoreSavedExtensions();
  createWindow();
  setupAutoUpdater();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
