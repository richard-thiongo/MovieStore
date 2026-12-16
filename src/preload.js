const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('movieStoreApi', {
  scanLibrary: () => ipcRenderer.invoke('library:scan'),
  getThumbnail: (targetPath) => ipcRenderer.invoke('library:get-thumbnail', targetPath),
  getMediaUrl: (targetPath) => ipcRenderer.invoke('library:get-media-url', targetPath),
  probeMedia: (targetPath) => ipcRenderer.invoke('library:probe-media', targetPath),
  loadSubtitle: (options) => ipcRenderer.invoke('library:load-subtitle', options),
  pickSubtitleFile: (defaultDir) => ipcRenderer.invoke('library:pick-subtitle-file', defaultDir),
  setFullscreen: (enabled) => ipcRenderer.invoke('window:set-fullscreen', enabled),
  isFullscreen: () => ipcRenderer.invoke('window:is-fullscreen'),
  onFullscreenChanged: (callback) => {
    const listener = (_event, isFull) => callback(isFull);
    ipcRenderer.on('window:fullscreen-changed', listener);
    return () => ipcRenderer.removeListener('window:fullscreen-changed', listener);
  },
  openInVlc: (targetPath, startTimeSeconds) =>
    ipcRenderer.invoke('library:open-in-vlc', targetPath, startTimeSeconds),
  createFolder: (folderName) => ipcRenderer.invoke('library:create-folder', folderName),
  deleteItem: (targetPath) => ipcRenderer.invoke('library:delete-item', targetPath),
  openPath: (targetPath) => ipcRenderer.invoke('library:open-path', targetPath),
  revealPath: (targetPath) => ipcRenderer.invoke('library:reveal-path', targetPath),
  onLibraryChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('library:changed', listener);
    return () => ipcRenderer.removeListener('library:changed', listener);
  }
});
