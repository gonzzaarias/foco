const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('nexo', {
  readWorkspace: () => ipcRenderer.sendSync('workspace:read'),
  saveWorkspace: data => ipcRenderer.sendSync('workspace:save', data),
  quitApp: () => ipcRenderer.invoke('app:quit'),
  openManual: () => ipcRenderer.invoke('manual:open'),
  listFiles: projectId => ipcRenderer.invoke('files:list', projectId),
  importFiles: projectId => ipcRenderer.invoke('files:import', projectId),
  importDroppedFiles: (projectId, entries) => ipcRenderer.invoke('files:import-dropped', projectId, entries),
  exportFile: id => ipcRenderer.invoke('files:export', id),
  readFile: id => ipcRenderer.invoke('files:read', id),
  listCaptureSources: () => ipcRenderer.invoke('screens:list'),
  captureScreenSource: id => ipcRenderer.invoke('screens:capture', id),
  deleteProject: id => ipcRenderer.invoke('projects:delete', id),
  readClipboardText: () => ipcRenderer.invoke('clipboard:read-text'),
  copyLink: url => ipcRenderer.invoke('link:copy', url),
  openExternal: url => ipcRenderer.invoke('link:open-external', url),
  createBackup: () => ipcRenderer.invoke('backup:create'),
  restoreBackup: () => ipcRenderer.invoke('backup:restore'),
  openPomodoroMini: () => ipcRenderer.invoke('pomodoro-mini:open'),
  closePomodoroMini: () => ipcRenderer.invoke('pomodoro-mini:close'),
  updatePomodoroMini: state => ipcRenderer.send('pomodoro-mini:update', state),
  togglePomodoroFromMini: () => ipcRenderer.send('pomodoro-mini:toggle'),
  onPomodoroToggle: callback => {
    const listener = () => callback();
    ipcRenderer.on('pomodoro-mini:toggle', listener);
    return () => ipcRenderer.removeListener('pomodoro-mini:toggle', listener);
  },
  onPomodoroMiniClosed: callback => {
    const listener = () => callback();
    ipcRenderer.on('pomodoro-mini:closed', listener);
    return () => ipcRenderer.removeListener('pomodoro-mini:closed', listener);
  },
  onPomodoroMiniState: callback => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('pomodoro-mini:state', listener);
    return () => ipcRenderer.removeListener('pomodoro-mini:state', listener);
  },
});
