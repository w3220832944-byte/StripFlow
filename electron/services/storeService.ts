import fs from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';
import type {
  AppDataSnapshot,
  AppSettings,
  BookSummary,
  LibraryRoot,
  ReadingProgress,
} from '../../src/shared/types';

export const DEFAULT_SETTINGS: AppSettings = {
  defaultWidthMode: 'unified',
  unifiedWidthPx: 720,
  imageGapPx: 0,
  preloadDistancePx: 3000,
  maxMountedChapters: 3,
  backgroundColor: '#0c0c0d',
  autoScrollSpeed: 120,
  theme: 'dark',
  customBgUrl: null,
  customBgOpacity: 0.45,
  customBgBlur: 4,
  novelFontSize: 18,
  novelLineHeight: 1.85,
  novelMaxWidthPx: 780,
  novelFontFamily: 'sans',
  novelReadingMode: 'scroll',
  novelPageAnim: 'cover',
  novelPaperTheme: 'parchment',
  novelBrightness: 1,
  novelEyeCare: false,
  scanHideInShelf: false,
  scanHideBlacklisted: true,
  scanBlacklist: [],
};

const EMPTY_DATA: AppDataSnapshot = {
  libraries: [],
  books: [],
  progressMap: {},
  settings: DEFAULT_SETTINGS,
};

class StoreService {
  private data: AppDataSnapshot = structuredClone(EMPTY_DATA);
  private loaded = false;
  private saveTimer: NodeJS.Timeout | null = null;

  private get storePath(): string {
    return path.join(app.getPath('userData'), 'stripflow-store.json');
  }

  async load(): Promise<AppDataSnapshot> {
    if (this.loaded) return this.data;
    try {
      const raw = await fs.readFile(this.storePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<AppDataSnapshot>;
      this.data = {
        libraries: Array.isArray(parsed.libraries) ? parsed.libraries : [],
        books: Array.isArray(parsed.books)
          ? parsed.books.map((b) => ({
              ...b,
              kind: b.kind ?? (b.sourceType === 'txt' || b.sourceType === 'epub' ? 'novel' : 'comic'),
            }))
          : [],
        progressMap: parsed.progressMap ?? {},
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      };
    } catch {
      this.data = structuredClone(EMPTY_DATA);
    }
    this.loaded = true;
    return this.data;
  }

  getSnapshot(): AppDataSnapshot {
    return this.data;
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.flush().catch(() => {});
    }, 200);
  }

  async flush(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    const dir = path.dirname(this.storePath);
    await fs.mkdir(dir, { recursive: true });
    const tmp = `${this.storePath}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(this.data, null, 2), 'utf-8');
    await fs.rename(tmp, this.storePath);
  }

  upsertLibrary(lib: LibraryRoot): void {
    const idx = this.data.libraries.findIndex(
      (l) => l.path.toLowerCase() === lib.path.toLowerCase()
    );
    if (idx >= 0) {
      this.data.libraries[idx] = { ...this.data.libraries[idx], ...lib };
    } else {
      this.data.libraries.push(lib);
    }
    this.scheduleSave();
  }

  removeLibrary(libraryId: string): void {
    this.data.libraries = this.data.libraries.filter((l) => l.id !== libraryId);
    this.data.books = this.data.books.filter((b) => b.libraryId !== libraryId);
    this.scheduleSave();
  }

  replaceLibraryBooks(libraryId: string, books: BookSummary[]): void {
    const existingById = new Map(this.data.books.map((b) => [b.id, b]));
    const kept = this.data.books.filter((b) => b.libraryId !== libraryId);
    const merged = books.map((b) => {
      const prev = existingById.get(b.id);
      return prev
        ? {
            ...b,
            title: prev.title,
            addedAt: prev.addedAt,
            lastReadAt: prev.lastReadAt,
            pinnedAt: prev.pinnedAt,
          }
        : b;
    });
    this.data.books = [...kept, ...merged];
    this.scheduleSave();
  }

  upsertBook(book: BookSummary): void {
    const idx = this.data.books.findIndex((b) => b.id === book.id);
    if (idx >= 0) {
      const prev = this.data.books[idx];
      this.data.books[idx] = {
        ...book,
        title: prev.title,
        libraryId: prev.libraryId ?? book.libraryId,
        addedAt: prev.addedAt,
        lastReadAt: prev.lastReadAt,
        pinnedAt: prev.pinnedAt,
      };
    } else {
      this.data.books.unshift(book);
    }
    this.scheduleSave();
  }

  removeBook(bookId: string): void {
    this.data.books = this.data.books.filter((b) => b.id !== bookId);
    delete this.data.progressMap[bookId];
    this.scheduleSave();
  }

  renameBook(bookId: string, title: string): void {
    const trimmed = title.trim();
    if (!trimmed) return;
    const book = this.data.books.find((b) => b.id === bookId);
    if (book) {
      book.title = trimmed;
      this.scheduleSave();
    }
  }

  togglePinBook(bookId: string): void {
    const book = this.data.books.find((b) => b.id === bookId);
    if (book) {
      if (book.pinnedAt) {
        delete book.pinnedAt;
      } else {
        book.pinnedAt = Date.now();
      }
      this.scheduleSave();
    }
  }

  mergeBooks(bookIds: string[], title: string): void {
    if (bookIds.length < 2) return;
    const idSet = new Set(bookIds);
    const mergedPaths: string[] = [];
    let totalChapters = 0;
    let firstCover: string | null = null;
    for (const id of bookIds) {
      const b = this.data.books.find((x) => x.id === id);
      if (!b) continue;
      if (!firstCover && b.coverUrl) firstCover = b.coverUrl;
      if (b.mergedPaths && b.mergedPaths.length > 0) {
        mergedPaths.push(...b.mergedPaths);
      } else if (b.sourcePath) {
        mergedPaths.push(b.sourcePath);
      }
      totalChapters += Math.max(1, b.chapterCount || 1);
    }
    if (mergedPaths.length < 2) return;
    const merged: BookSummary = {
      id: `merged-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      kind: 'comic',
      title: title.trim() || '合并漫画',
      sourcePath: mergedPaths[0],
      sourceType: 'merged',
      mergedPaths,
      coverUrl: firstCover,
      chapterCount: totalChapters,
      addedAt: Date.now(),
    };
    this.data.books = [merged, ...this.data.books.filter((b) => !idSet.has(b.id))];
    this.scheduleSave();
  }

  saveProgress(progress: ReadingProgress): void {
    this.data.progressMap[progress.bookId] = progress;
    const book = this.data.books.find((b) => b.id === progress.bookId);
    if (book) {
      book.lastReadAt = progress.updatedAt;
    }
    this.scheduleSave();
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    this.data.settings = { ...this.data.settings, ...partial };
    this.scheduleSave();
    return this.data.settings;
  }
}

export const storeService = new StoreService();
