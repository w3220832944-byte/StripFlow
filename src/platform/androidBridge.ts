import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import type {
  AppDataSnapshot,
  AppSettings,
  AutoScanOptions,
  AutoScanProgress,
  DiscoveredItem,
  OpenBookResult,
  ReadingProgress,
  ScanQuickTargets,
  StripFlowAPI,
} from '../shared/types';

interface NativeStripFlowPlugin {
  getSnapshot(): Promise<AppDataSnapshot>;
  importPaths(opts: { paths: string[] }): Promise<{ snapshot: AppDataSnapshot; openedBookId?: string }>;
  removeBook(opts: { bookId: string }): Promise<AppDataSnapshot>;
  renameBook(opts: { bookId: string; title: string }): Promise<AppDataSnapshot>;
  togglePinBook(opts: { bookId: string }): Promise<AppDataSnapshot>;
  mergeBooks(opts: { bookIds: string[]; title: string }): Promise<AppDataSnapshot>;
  previewBookPages(opts: { bookId: string; limit?: number }): Promise<{ urls: string[] }>;
  openBook(opts: { bookId: string }): Promise<OpenBookResult>;
  getComicChapter(opts: { bookId: string; chapterIndex: number }): Promise<import('../shared/types').ComicChapter>;
  getNovelChapter(opts: { bookId: string; chapterIndex: number }): Promise<import('../shared/types').NovelChapter>;
  saveProgress(opts: { progress: ReadingProgress }): Promise<void>;
  updateSettings(opts: { partial: Partial<AppSettings> }): Promise<AppSettings>;
  clearCache(): Promise<void>;
  toggleFullscreen(): Promise<{ fullscreen: boolean }>;
  pickFile(opts: { mime: string }): Promise<{ snapshot: AppDataSnapshot; openedBookId?: string }>;
  pickFolder(opts: { scanOnly?: boolean }): Promise<{ snapshot?: AppDataSnapshot; path?: string | null }>;
  pickBackgroundImage(): Promise<{ url: string | null }>;
  getScanQuickTargets(): Promise<ScanQuickTargets>;
  startAutoScan(opts: AutoScanOptions): Promise<{ items: DiscoveredItem[] }>;
  cancelAutoScan(): Promise<void>;
  addListener(
    eventName: 'autoScanProgress',
    listenerFunc: (progress: AutoScanProgress) => void
  ): Promise<PluginListenerHandle>;
}

const NativeStripFlow = registerPlugin<NativeStripFlowPlugin>('StripFlow');

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function initPlatformBridge(): void {
  if (window.stripflow) return;
  if (!Capacitor.isNativePlatform()) return;

  const api: StripFlowAPI = {
    getSnapshot: () => NativeStripFlow.getSnapshot(),
    addLibrary: async () => NativeStripFlow.getSnapshot(),
    removeLibrary: async () => NativeStripFlow.getSnapshot(),
    rescanLibrary: async () => NativeStripFlow.getSnapshot(),
    importPaths: (paths) => NativeStripFlow.importPaths({ paths }),
    pickFolder: async () => {
      const res = await NativeStripFlow.pickFolder({ scanOnly: false });
      return { snapshot: res.snapshot ?? (await NativeStripFlow.getSnapshot()) };
    },
    pickArchive: () => NativeStripFlow.pickFile({ mime: '*/*' }),
    pickNovel: () => NativeStripFlow.pickFile({ mime: '*/*' }),
    removeBook: (bookId) => NativeStripFlow.removeBook({ bookId }),
    renameBook: (bookId, title) => NativeStripFlow.renameBook({ bookId, title }),
    togglePinBook: (bookId) => NativeStripFlow.togglePinBook({ bookId }),
    mergeBooks: (bookIds, title) => NativeStripFlow.mergeBooks({ bookIds, title }),
    previewBookPages: async (bookId, limit = 4) => {
      const res = await NativeStripFlow.previewBookPages({ bookId, limit });
      return res.urls ?? [];
    },
    openBook: (bookId) => NativeStripFlow.openBook({ bookId }),
    getComicChapter: (bookId, chapterIndex) => NativeStripFlow.getComicChapter({ bookId, chapterIndex }),
    getNovelChapter: (bookId, chapterIndex) => NativeStripFlow.getNovelChapter({ bookId, chapterIndex }),
    saveProgress: (progress) => NativeStripFlow.saveProgress({ progress }),
    updateSettings: (partial) => NativeStripFlow.updateSettings({ partial }),
    pickBackgroundImage: async () => {
      const res = await NativeStripFlow.pickBackgroundImage();
      return res.url ?? null;
    },
    revealInExplorer: async () => {},
    toggleFullscreen: async () => {
      const res = await NativeStripFlow.toggleFullscreen();
      return Boolean(res.fullscreen);
    },
    getContextMenuStatus: async () => ({ supported: false, registered: false }),
    setContextMenuRegistered: async () => ({ supported: false, registered: false }),
    clearCache: () => NativeStripFlow.clearCache(),
    pickScanDirectory: async () => {
      const res = await NativeStripFlow.pickFolder({ scanOnly: true });
      return res.path ?? null;
    },
    getScanQuickTargets: () => NativeStripFlow.getScanQuickTargets(),
    startAutoScan: async (options) => {
      const res = await NativeStripFlow.startAutoScan(options);
      return res.items ?? [];
    },
    cancelAutoScan: () => NativeStripFlow.cancelAutoScan(),
    onAutoScanProgress: (callback) => {
      let handle: PluginListenerHandle | null = null;
      let disposed = false;
      NativeStripFlow.addListener('autoScanProgress', callback).then((h) => {
        if (disposed) {
          h.remove();
        } else {
          handle = h;
        }
      });
      return () => {
        disposed = true;
        handle?.remove();
      };
    },
    onOpenExternalTarget: () => () => {},
  };

  window.stripflow = api;
  window.stripflowUtils = {
    getPathForFile: () => '',
  };
}
