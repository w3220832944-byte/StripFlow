import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { AppSettings, ReadingProgress, StripFlowAPI } from '../src/shared/types';

const api: StripFlowAPI = {
  getSnapshot: () => ipcRenderer.invoke('store:getSnapshot'),
  addLibrary: () => ipcRenderer.invoke('library:add'),
  removeLibrary: (libraryId: string) => ipcRenderer.invoke('library:remove', libraryId),
  rescanLibrary: (libraryId: string) => ipcRenderer.invoke('library:rescan', libraryId),
  importPaths: (paths: string[]) => ipcRenderer.invoke('book:importPaths', paths),
  pickFolder: () => ipcRenderer.invoke('book:pickFolder'),
  pickArchive: () => ipcRenderer.invoke('book:pickArchive'),
  pickNovel: () => ipcRenderer.invoke('book:pickNovel'),
  removeBook: (bookId: string) => ipcRenderer.invoke('book:remove', bookId),
  renameBook: (bookId: string, title: string) => ipcRenderer.invoke('book:rename', bookId, title),
  togglePinBook: (bookId: string) => ipcRenderer.invoke('book:togglePin', bookId),
  mergeBooks: (bookIds: string[], title: string) => ipcRenderer.invoke('book:merge', bookIds, title),
  previewBookPages: (bookId: string, limit = 4) =>
    ipcRenderer.invoke('book:previewPages', bookId, limit),
  openBook: (bookId: string) => ipcRenderer.invoke('book:open', bookId),
  saveProgress: (progress: ReadingProgress) => ipcRenderer.invoke('progress:save', progress),
  updateSettings: (partial: Partial<AppSettings>) => ipcRenderer.invoke('settings:update', partial),
  pickBackgroundImage: () => ipcRenderer.invoke('settings:pickBackgroundImage'),
  revealInExplorer: (targetPath: string) => ipcRenderer.invoke('system:reveal', targetPath),
  toggleFullscreen: () => ipcRenderer.invoke('window:toggleFullscreen'),
  getContextMenuStatus: () => ipcRenderer.invoke('system:contextMenuStatus'),
  setContextMenuRegistered: (enable: boolean) =>
    ipcRenderer.invoke('system:setContextMenu', enable),
  clearCache: () => ipcRenderer.invoke('system:clearCache'),
  pickScanDirectory: () => ipcRenderer.invoke('scan:pickDirectory'),
  getScanQuickTargets: () => ipcRenderer.invoke('scan:getQuickTargets'),
  startAutoScan: (options) => ipcRenderer.invoke('scan:start', options),
  cancelAutoScan: () => ipcRenderer.invoke('scan:cancel'),
  onAutoScanProgress: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: any) => callback(progress);
    ipcRenderer.on('scan:progress', handler);
    return () => ipcRenderer.removeListener('scan:progress', handler);
  },
  onOpenExternalTarget: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: any) => callback(payload);
    ipcRenderer.on('app:openExternalTarget', handler);
    return () => ipcRenderer.removeListener('app:openExternalTarget', handler);
  },
};

contextBridge.exposeInMainWorld('stripflow', api);
contextBridge.exposeInMainWorld('stripflowUtils', {
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
});
