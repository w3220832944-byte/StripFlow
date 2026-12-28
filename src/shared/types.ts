export type BookKind = 'comic' | 'novel';

export type ComicSourceType = 'folder' | 'zip' | 'rar' | '7z' | 'txt' | 'epub' | 'merged';

export type WidthMode = 'unified' | 'original' | 'fit';

export type ThemeId = 'dark' | 'light' | 'snow' | 'sepia' | 'midnight' | 'custom';

export type NovelFontFamily = 'sans' | 'serif' | 'kai';

export type NovelReadingMode = 'scroll' | 'paginated';

export type NovelPageAnim = 'cover' | 'slide' | 'scroll' | 'none';

export type NovelPaperTheme = 'default' | 'white' | 'parchment' | 'green' | 'blue' | 'night' | 'oled';

export interface ComicPage {
  /** Display file name, e.g. 00001.webp */
  name: string;
  /** Ready-to-use comic:// URL */
  url: string;
}

export interface ComicChapter {
  id: string;
  name: string;
  pageCount: number;
  /** Estimated natural width in pixels (fallback 720) */
  width: number;
  pages?: ComicPage[];
}

export interface BookSummary {
  id: string;
  kind: BookKind;
  title: string;
  author?: string;
  sourcePath: string;
  sourceType: ComicSourceType;
  mergedPaths?: string[];
  libraryId?: string;
  coverUrl: string | null;
  chapterCount: number;
  addedAt: number;
  lastReadAt?: number;
  pinnedAt?: number;
}

export interface BookDetail extends BookSummary {
  kind: 'comic';
  chapters: ComicChapter[];
}

export interface NovelChapter {
  id: string;
  title: string;
  paragraphs?: string[];
  html?: string;
}

export interface NovelDetail extends BookSummary {
  kind: 'novel';
  chapters: NovelChapter[];
}

export type OpenBookResult = BookDetail | NovelDetail;

export interface ReadingProgress {
  bookId: string;
  chapterIndex: number;
  pageIndex: number;
  scrollY: number;
  zoom: number;
  widthMode: WidthMode;
  updatedAt: number;
}

export interface LibraryRoot {
  id: string;
  name: string;
  path: string;
  addedAt: number;
}

export interface AppSettings {
  defaultWidthMode: WidthMode;
  unifiedWidthPx: number;
  imageGapPx: number;
  preloadDistancePx: number;
  maxMountedChapters: number;
  backgroundColor: string;
  autoScrollSpeed: number;
  theme: ThemeId;
  customBgUrl: string | null;
  customBgOpacity: number;
  customBgBlur: number;
  novelFontSize: number;
  novelLineHeight: number;
  novelMaxWidthPx: number;
  novelFontFamily: NovelFontFamily;
  novelReadingMode?: NovelReadingMode;
  novelPageAnim?: NovelPageAnim;
  novelPaperTheme?: NovelPaperTheme;
  novelBrightness?: number;
  novelEyeCare?: boolean;
  scanHideInShelf?: boolean;
  scanHideBlacklisted?: boolean;
  scanBlacklist?: string[];
}

export interface AppDataSnapshot {
  libraries: LibraryRoot[];
  books: BookSummary[];
  progressMap: Record<string, ReadingProgress>;
  settings: AppSettings;
}

export interface ContextMenuStatus {
  supported: boolean;
  registered: boolean;
}

export interface AutoScanOptions {
  rootDirs: string[];
  includeComicFolders: boolean;
  includeArchives: boolean;
  includeNovels: boolean;
  maxDepth?: number;
}

export interface ScanQuickTargets {
  drives: string[];
  commonDirs: string[];
}

export interface DiscoveredItem {
  path: string;
  title: string;
  kind: BookKind;
  sourceType: ComicSourceType;
  reason: string;
  confidence: 'high' | 'medium';
  sizeBytes?: number;
  alreadyInShelf?: boolean;
}

export interface AutoScanProgress {
  scanningDir: string;
  scannedDirs: number;
  foundCount: number;
}

export interface StripFlowAPI {
  getSnapshot: () => Promise<AppDataSnapshot>;
  addLibrary: () => Promise<AppDataSnapshot>;
  removeLibrary: (libraryId: string) => Promise<AppDataSnapshot>;
  rescanLibrary: (libraryId: string) => Promise<AppDataSnapshot>;
  importPaths: (paths: string[]) => Promise<{ snapshot: AppDataSnapshot; openedBookId?: string }>;
  pickFolder: () => Promise<{ snapshot: AppDataSnapshot; openedBookId?: string }>;
  pickArchive: () => Promise<{ snapshot: AppDataSnapshot; openedBookId?: string }>;
  pickNovel: () => Promise<{ snapshot: AppDataSnapshot; openedBookId?: string }>;
  removeBook: (bookId: string) => Promise<AppDataSnapshot>;
  renameBook: (bookId: string, title: string) => Promise<AppDataSnapshot>;
  togglePinBook: (bookId: string) => Promise<AppDataSnapshot>;
  mergeBooks: (bookIds: string[], title: string) => Promise<AppDataSnapshot>;
  previewBookPages: (bookId: string, limit?: number) => Promise<string[]>;
  openBook: (bookId: string) => Promise<OpenBookResult>;
  getComicChapter?: (bookId: string, chapterIndex: number) => Promise<ComicChapter>;
  getNovelChapter?: (bookId: string, chapterIndex: number) => Promise<NovelChapter>;
  saveProgress: (progress: ReadingProgress) => Promise<void>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  pickBackgroundImage: () => Promise<string | null>;
  revealInExplorer: (targetPath: string) => Promise<void>;
  toggleFullscreen: () => Promise<boolean>;
  getContextMenuStatus: () => Promise<ContextMenuStatus>;
  setContextMenuRegistered: (enable: boolean) => Promise<ContextMenuStatus>;
  clearCache: () => Promise<void>;
  pickScanDirectory: () => Promise<string | null>;
  getScanQuickTargets: () => Promise<ScanQuickTargets>;
  startAutoScan: (options: AutoScanOptions) => Promise<DiscoveredItem[]>;
  cancelAutoScan: () => Promise<void>;
  onAutoScanProgress: (callback: (progress: AutoScanProgress) => void) => () => void;
  onOpenExternalTarget: (callback: (payload: { snapshot: AppDataSnapshot; bookId: string }) => void) => () => void;
}

declare global {
  interface Window {
    stripflow: StripFlowAPI;
    stripflowUtils: {
      getPathForFile: (file: File) => string;
    };
  }
}
