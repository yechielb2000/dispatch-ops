const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopUpdates', {
  getVersion: () => ipcRenderer.invoke('desktop:version'),
  checkForUpdates: () => ipcRenderer.invoke('desktop:check-updates'),
  installUpdate: () => ipcRenderer.invoke('desktop:install-update'),
  openLogs: () => ipcRenderer.invoke('desktop:open-logs'),
});
