const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('evoAPI', {
  // Window controls
  minimize: () => ipcRenderer.send('win:minimize'),
  maximize: () => ipcRenderer.send('win:maximize'),
  close: () => ipcRenderer.send('win:close'),
  getVersion: () => ipcRenderer.invoke('app:version'),

  // Adblocker
  getAdblockStatus: () => ipcRenderer.invoke('adblock:get-status'),
  toggleAdblock: (enabled) => ipcRenderer.invoke('adblock:toggle', enabled),
  onAdblockCount: (cb) => ipcRenderer.on('adblock:count', (_e, count) => cb(count)),

  // VPN / Proxy
  setProxy: (payload) => ipcRenderer.invoke('vpn:set-proxy', payload),

  // Extensions (Load unpacked, Pack, Update, Toggle, Remove)
  listExtensions: () => ipcRenderer.invoke('ext:list'),
  loadUnpackedExtension: () => ipcRenderer.invoke('ext:load-unpacked'),
  packExtension: () => ipcRenderer.invoke('ext:pack'),
  updateAllExtensions: () => ipcRenderer.invoke('ext:update-all'),
  toggleExtension: (id, enabled) => ipcRenderer.invoke('ext:toggle', { id, enabled }),
  removeExtension: (id) => ipcRenderer.invoke('ext:remove', id),

  // Site Permissions
  getPermissions: () => ipcRenderer.invoke('perms:get'),
  setPermissions: (perms) => ipcRenderer.invoke('perms:set', perms),

  // Auto-updater
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  installUpdate: () => ipcRenderer.send('updater:install'),
  onUpdaterStatus: (cb) => ipcRenderer.on('updater:status', (_e, status) => cb(status)),

  // External links
  openExternal: (url) => ipcRenderer.send('shell:open-external', url)
});
