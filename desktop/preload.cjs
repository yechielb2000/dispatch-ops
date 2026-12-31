const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopUpdates', {
  getVersion: () => ipcRenderer.invoke('desktop:version'),
  checkForUpdates: () => ipcRenderer.invoke('desktop:check-updates'),
  installUpdate: () => ipcRenderer.invoke('desktop:install-update'),
  openLogs: () => ipcRenderer.invoke('desktop:open-logs'),
});

contextBridge.exposeInMainWorld('desktopAI', {
  getStatus: () => ipcRenderer.invoke('ai:status'),
  startChat: (payload) => ipcRenderer.invoke('ai:start-chat', payload),
  abortChat: (requestId) => ipcRenderer.invoke('ai:abort-chat', requestId),
  submitToolResult: (payload) => ipcRenderer.invoke('ai:tool-result', payload),
  onStreamEvent: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('ai:stream-event', listener);
    return () => ipcRenderer.removeListener('ai:stream-event', listener);
  },
});
