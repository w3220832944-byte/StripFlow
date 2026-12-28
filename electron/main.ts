import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell } from 'electron';
import { clearArchiveCache } from './services/archiveService';
import { runAutoScan } from './services/autoScanner';
import { buildLocalPageUrl, scanBookDetail, scanLibraryRoot } from './services/comicScanner';
import {
  registerComicProtocolHandler,
  registerComicProtocolSchemes,
} from './services/protocolService';
import { storeService } from './services/storeService';
import {
  getContextMenuStatus,
  setContextMenuRegistered,
} from './services/windowsIntegration';

registerComicProtocolSchemes();

let mainWindow: BrowserWindow | null = null;
let pendingExternalPath: string | null = null;
let scanCancelled = false;

function extractTargetPathFromArgv(argv: string[]): string | null {
  const start = app.isPackaged ? 1 : 2;
  for (let i = start; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg || arg.startsWith('-')) continue;
    const resolved = path.resolve(arg);
    if (fs.existsSync(resolved)) return resolved;
  }
  return null;
}

async function importSingleOrMany(
  paths: string[]
): Promise<{ openedBookId?: string }> {
  let openedBookId: string | undefined;
  for (const p of paths) {
    const detail = await scanBookDetail(p).catch(() => null);
    if (detail) {
      const { chapters: _ch, ...summary } = detail;
      storeService.upsertBook(summary);
      if (!openedBookId) openedBookId = summary.id;
    }
  }
  return { openedBookId };
}

async function handleExternalPath(targetPath: string): Promise<void> {
  const { openedBookId } = await importSingleOrMany([targetPath]);
  if (openedBookId && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app:openExternalTarget', {
      snapshot: storeService.getSnapshot(),
      bookId: openedBookId,
    });
  }
}

function createWindow(): void {
  nativeTheme.themeSource = 'dark';
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 760,
    minHeight: 540,
    backgroundColor: '#0c0c0d',
    title: 'StripFlow',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.webContents.on('did-finish-load', () => {
    if (pendingExternalPath) {
      const target = pendingExternalPath;
      pendingExternalPath = null;
      handleExternalPath(target).catch(() => {});
    }
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('store:getSnapshot', () => storeService.getSnapshot());

  ipcMain.handle('library:add', async () => {
    if (!mainWindow) return storeService.getSnapshot();
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择本地漫画库根目录',
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return storeService.getSnapshot();
    const dir = path.resolve(res.filePaths[0]);
    const id = crypto.createHash('sha1').update(dir.toLowerCase()).digest('hex').slice(0, 12);
    storeService.upsertLibrary({
      id,
      name: path.basename(dir) || dir,
      path: dir,
      addedAt: Date.now(),
    });
    const books = await scanLibraryRoot(dir, id);
    storeService.replaceLibraryBooks(id, books);
    return storeService.getSnapshot();
  });

  ipcMain.handle('library:remove', (_e, libraryId: string) => {
    storeService.removeLibrary(libraryId);
    return storeService.getSnapshot();
  });

  ipcMain.handle('library:rescan', async (_e, libraryId: string) => {
    const lib = storeService.getSnapshot().libraries.find((l) => l.id === libraryId);
    if (lib) {
      const books = await scanLibraryRoot(lib.path, lib.id);
      storeService.replaceLibraryBooks(lib.id, books);
    }
    return storeService.getSnapshot();
  });

  ipcMain.handle('book:importPaths', async (_e, paths: string[]) => {
    const { openedBookId } = await importSingleOrMany(paths);
    return { snapshot: storeService.getSnapshot(), openedBookId };
  });

  ipcMain.handle('book:pickFolder', async () => {
    if (!mainWindow) return { snapshot: storeService.getSnapshot() };
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '打开单本漫画文件夹',
      properties: ['openDirectory', 'multiSelections'],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { snapshot: storeService.getSnapshot() };
    }
    const { openedBookId } = await importSingleOrMany(res.filePaths);
    return { snapshot: storeService.getSnapshot(), openedBookId };
  });

  ipcMain.handle('book:pickArchive', async () => {
    if (!mainWindow) return { snapshot: storeService.getSnapshot() };
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '打开漫画压缩包',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '漫画压缩包 (ZIP/CBZ/RAR/CBR/7Z)', extensions: ['zip', 'cbz', 'rar', 'cbr', '7z', 'cb7'] },
        { name: '所有文件', extensions: ['*'] },
      ],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { snapshot: storeService.getSnapshot() };
    }
    const { openedBookId } = await importSingleOrMany(res.filePaths);
    return { snapshot: storeService.getSnapshot(), openedBookId };
  });

  ipcMain.handle('book:pickNovel', async () => {
    if (!mainWindow) return { snapshot: storeService.getSnapshot() };
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '打开本地小说 (TXT / EPUB)',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '小说文件 (TXT / EPUB)', extensions: ['txt', 'epub'] },
        { name: '所有文件', extensions: ['*'] },
      ],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { snapshot: storeService.getSnapshot() };
    }
    const { openedBookId } = await importSingleOrMany(res.filePaths);
    return { snapshot: storeService.getSnapshot(), openedBookId };
  });

  ipcMain.handle('book:remove', (_e, bookId: string) => {
    storeService.removeBook(bookId);
    return storeService.getSnapshot();
  });

  ipcMain.handle('book:rename', (_e, bookId: string, title: string) => {
    storeService.renameBook(bookId, title);
    return storeService.getSnapshot();
  });

  ipcMain.handle('book:togglePin', (_e, bookId: string) => {
    storeService.togglePinBook(bookId);
    return storeService.getSnapshot();
  });

  ipcMain.handle('book:merge', (_e, bookIds: string[], title: string) => {
    storeService.mergeBooks(bookIds, title);
    return storeService.getSnapshot();
  });

  ipcMain.handle('book:previewPages', async (_e, bookId: string, limit = 4) => {
    const book = storeService.getSnapshot().books.find((b) => b.id === bookId);
    if (!book) return [];
    const target = book.mergedPaths?.[0] ?? book.sourcePath;
    const detail = await scanBookDetail(target, book.libraryId);
    if (!detail || detail.kind !== 'comic') return [];
    const urls: string[] = [];
    for (const ch of detail.chapters) {
      for (const p of ch.pages ?? []) {
        urls.push(p.url);
        if (urls.length >= limit) return urls;
      }
    }
    return urls;
  });

  ipcMain.handle('book:open', async (_e, bookId: string) => {
    const book = storeService.getSnapshot().books.find((b) => b.id === bookId);
    if (!book) throw new Error('Book not found');
    if (book.mergedPaths && book.mergedPaths.length > 0) {
      const chapters = [];
      for (let i = 0; i < book.mergedPaths.length; i++) {
        const part = await scanBookDetail(book.mergedPaths[i], book.libraryId);
        if (!part || part.kind !== 'comic') continue;
        for (let j = 0; j < part.chapters.length; j++) {
          const ch = part.chapters[j];
          chapters.push({
            ...ch,
            id: `m-${i}-${j}-${ch.id}`,
            name: part.chapters.length === 1 ? part.title : `${part.title} · ${ch.name}`,
          });
        }
      }
      if (chapters.length === 0) throw new Error('合并的漫画源文件均已失效');
      return { ...book, kind: 'comic' as const, chapterCount: chapters.length, chapters };
    }
    const detail = await scanBookDetail(book.sourcePath, book.libraryId);
    if (!detail) throw new Error('无法读取该漫画，请检查本地路径是否存在');
    return { ...detail, title: book.title };
  });

  ipcMain.handle('progress:save', (_e, progress) => {
    storeService.saveProgress(progress);
  });

  ipcMain.handle('settings:update', (_e, partial) => storeService.updateSettings(partial));

  ipcMain.handle('settings:pickBackgroundImage', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择自定义主题背景图片',
      properties: ['openFile'],
      filters: [
        { name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'bmp'] },
      ],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return buildLocalPageUrl(path.resolve(res.filePaths[0]));
  });

  ipcMain.handle('system:reveal', (_e, targetPath: string) => {
    shell.showItemInFolder(targetPath);
  });

  ipcMain.handle('window:toggleFullscreen', () => {
    if (!mainWindow) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  });

  ipcMain.handle('system:contextMenuStatus', () => getContextMenuStatus());
  ipcMain.handle('system:setContextMenu', (_e, enable: boolean) =>
    setContextMenuRegistered(enable)
  );
  ipcMain.handle('system:clearCache', () => clearArchiveCache());

  ipcMain.handle('scan:pickDirectory', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择要自动扫描的文件夹或磁盘根目录',
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return path.resolve(res.filePaths[0]);
  });

  ipcMain.handle('scan:getQuickTargets', async () => {
    const drives: string[] = [];
    if (process.platform === 'win32') {
      for (let code = 67; code <= 90; code++) {
        const letter = `${String.fromCharCode(code)}:\\`;
        if (fs.existsSync(letter)) drives.push(letter);
      }
    } else {
      drives.push(app.getPath('home'));
    }
    const commonDirs = [
      app.getPath('desktop'),
      app.getPath('downloads'),
      app.getPath('documents'),
    ].filter((p, idx, arr) => fs.existsSync(p) && arr.indexOf(p) === idx);
    return { drives, commonDirs };
  });

  ipcMain.handle('scan:cancel', () => {
    scanCancelled = true;
  });

  ipcMain.handle('scan:start', async (_e, options) => {
    scanCancelled = false;
    const existing = new Set<string>();
    for (const b of storeService.getSnapshot().books) {
      if (b.sourcePath) existing.add(path.resolve(b.sourcePath).toLowerCase());
      if (b.mergedPaths) {
        for (const mp of b.mergedPaths) {
          if (mp) existing.add(path.resolve(mp).toLowerCase());
        }
      }
    }
    return runAutoScan(
      options,
      existing,
      (progress) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('scan:progress', progress);
        }
      },
      () => scanCancelled
    );
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    const target = extractTargetPathFromArgv(argv);
    if (target) handleExternalPath(target).catch(() => {});
  });

  pendingExternalPath = extractTargetPathFromArgv(process.argv);

  app.whenReady().then(async () => {
    await storeService.load();
    registerComicProtocolHandler();
    registerIpcHandlers();
    createWindow();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    storeService.flush().catch(() => {});
    clearArchiveCache().catch(() => {});
  });
}
