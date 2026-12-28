import React, { useCallback, useEffect, useState } from 'react';
import { Upload } from 'lucide-react';
import type { AppDataSnapshot, AppSettings, BookKind, OpenBookResult } from './shared/types';
import { BookshelfView } from './components/BookshelfView';
import { ReaderView } from './components/ReaderView';
import { NovelReaderView } from './components/NovelReaderView';
import { SettingsModal } from './components/SettingsModal';
import { ImportModal } from './components/ImportModal';
import { ThemeBackground } from './components/ThemeBackground';
import { isAndroidNative } from './platform/androidBridge';

export default function App() {
  const [snapshot, setSnapshot] = useState<AppDataSnapshot | null>(null);
  const [shelfMode, setShelfMode] = useState<BookKind>('comic');
  const [activeBook, setActiveBook] = useState<OpenBookResult | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  }, []);

  const openBookById = useCallback(
    async (bookId: string) => {
      setBusy(true);
      try {
        const detail = await window.stripflow.openBook(bookId);
        setActiveBook(detail);
      } catch (err) {
        showToast(err instanceof Error ? err.message : '打开漫画失败');
      } finally {
        setBusy(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    const theme = snapshot?.settings.theme ?? 'dark';
    document.documentElement.dataset.theme = theme;
  }, [snapshot?.settings.theme]);

  useEffect(() => {
    window.stripflow
      .getSnapshot()
      .then(setSnapshot)
      .catch(() => showToast('加载书架数据失败'));

    const unsub = window.stripflow.onOpenExternalTarget(async ({ snapshot: nextSnap, bookId }) => {
      setSnapshot(nextSnap);
      await openBookById(bookId);
    });
    return unsub;
  }, [openBookById, showToast]);

  // Global drag-and-drop support for folders & archives (desktop only)
  useEffect(() => {
    if (isAndroidNative()) return;
    let dragCounter = 0;
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragCounter++;
      setDragging(true);
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) setDragging(false);
    };
    const onDrop = async (e: DragEvent) => {
      e.preventDefault();
      dragCounter = 0;
      setDragging(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length === 0) return;
      const paths = files
        .map((f) => window.stripflowUtils?.getPathForFile(f) || '')
        .filter(Boolean);
      if (paths.length === 0) return;

      setBusy(true);
      try {
        const res = await window.stripflow.importPaths(paths);
        setSnapshot(res.snapshot);
        if (res.openedBookId) {
          const added = res.snapshot.books.find((b) => b.id === res.openedBookId);
          if (added?.kind === 'novel') setShelfMode('novel');
          else if (added) setShelfMode('comic');
          showToast(added?.kind === 'novel' ? '已添加到小说书架' : '已添加到漫画书架');
        } else {
          showToast('未在拖入的路径中找到可导入的漫画或小说');
        }
      } finally {
        setBusy(false);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [openBookById, showToast]);

  const handleBackToShelf = useCallback(async () => {
    setActiveBook(null);
    const fresh = await window.stripflow.getSnapshot();
    setSnapshot(fresh);
  }, []);

  // Handle Android system back gesture / hardware back button
  useEffect(() => {
    const win = window as unknown as { __stripflowHandleBack?: () => boolean };
    win.__stripflowHandleBack = () => {
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      if (importOpen) {
        setImportOpen(false);
        return true;
      }
      if (activeBook) {
        const ev = new CustomEvent('stripflow:reader-back', { cancelable: true });
        window.dispatchEvent(ev);
        if (!ev.defaultPrevented) {
          void handleBackToShelf();
        }
        return true;
      }
      const shelfEv = new CustomEvent('stripflow:shelf-back', { cancelable: true });
      window.dispatchEvent(shelfEv);
      return shelfEv.defaultPrevented;
    };
    return () => {
      delete win.__stripflowHandleBack;
    };
  }, [settingsOpen, importOpen, activeBook, handleBackToShelf]);

  const handleUpdateSettings = async (partial: Partial<AppSettings>) => {
    const nextSettings = await window.stripflow.updateSettings(partial);
    setSnapshot((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
  };

  if (!snapshot) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#0c0c0d] text-xs text-zinc-500">
        正在启动 StripFlow...
      </div>
    );
  }

  return (
    <div className="relative min-h-screen w-full" style={{ color: 'var(--sf-text)' }}>
      <ThemeBackground settings={snapshot.settings} />
      <div className="relative z-10 min-h-screen w-full">
        {activeBook ? (
          activeBook.kind === 'novel' ? (
            <NovelReaderView
              key={activeBook.id}
              book={activeBook}
              initialProgress={snapshot.progressMap[activeBook.id]}
              settings={snapshot.settings}
              onUpdateSettings={handleUpdateSettings}
              onBack={handleBackToShelf}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          ) : (
            <ReaderView
              key={activeBook.id}
              book={activeBook}
              initialProgress={snapshot.progressMap[activeBook.id]}
              settings={snapshot.settings}
              onBack={handleBackToShelf}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )
        ) : (
        <BookshelfView
          snapshot={snapshot}
          mode={shelfMode}
          onModeChange={setShelfMode}
          busy={busy}
          onSelectTheme={async (theme) => {
            if (theme === 'custom' && !snapshot.settings.customBgUrl) {
              setSettingsOpen(true);
              return;
            }
            await handleUpdateSettings({ theme });
          }}
          onAddLibrary={async () => {
            setBusy(true);
            try {
              setSnapshot(await window.stripflow.addLibrary());
            } finally {
              setBusy(false);
            }
          }}
          onRemoveLibrary={async (id) => {
            setSnapshot(await window.stripflow.removeLibrary(id));
          }}
          onRescanLibrary={async (id) => {
            setBusy(true);
            try {
              setSnapshot(await window.stripflow.rescanLibrary(id));
              showToast('漫画库重新扫描完成');
            } finally {
              setBusy(false);
            }
          }}
          onOpenImport={() => setImportOpen(true)}
          onOpenBook={openBookById}
          onRemoveBook={async (id) => {
            setSnapshot(await window.stripflow.removeBook(id));
          }}
          onRenameBook={async (id, title) => {
            setSnapshot(await window.stripflow.renameBook(id, title));
            showToast('已更新备注名称');
          }}
          onTogglePinBook={async (id) => {
            const wasPinned = Boolean(snapshot.books.find((b) => b.id === id)?.pinnedAt);
            setSnapshot(await window.stripflow.togglePinBook(id));
            showToast(wasPinned ? '已取消置顶' : '已置顶到书架顶部');
          }}
          onMergeBooks={async (ids, title) => {
            setSnapshot(await window.stripflow.mergeBooks(ids, title));
            showToast(`已合并为「${title}」`);
          }}
          onRevealPath={(p) => window.stripflow.revealInExplorer(p)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={snapshot.settings}
          onUpdate={handleUpdateSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {importOpen && (
        <ImportModal
          mode={shelfMode}
          settings={snapshot.settings}
          onUpdateSettings={handleUpdateSettings}
          onImportScanned={async (paths) => {
            const res = await window.stripflow.importPaths(paths);
            setSnapshot(res.snapshot);
            showToast(`已导入 ${paths.length} 本到书架`);
          }}
          onPickFolder={async () => {
            const res = await window.stripflow.pickFolder();
            setSnapshot(res.snapshot);
            if (res.openedBookId) showToast('已添加到书架');
          }}
          onPickArchive={async () => {
            const res = await window.stripflow.pickArchive();
            setSnapshot(res.snapshot);
            if (res.openedBookId) showToast('已添加到书架');
          }}
          onPickNovel={async () => {
            const res = await window.stripflow.pickNovel();
            setSnapshot(res.snapshot);
            if (res.openedBookId) showToast('已添加到书架');
          }}
          onAddLibrary={async () => {
            setSnapshot(await window.stripflow.addLibrary());
            showToast('书库添加并扫描完成');
          }}
          onClose={() => setImportOpen(false)}
        />
      )}

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-indigo-950/70 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-indigo-400 bg-zinc-950/80 px-10 py-8 text-indigo-200">
            <Upload className="h-10 w-10" />
            <div className="text-base font-semibold">松开即可添加到书架</div>
            <div className="text-xs text-indigo-300/80">
              支持漫画目录、ZIP / CBZ / RAR / CBR / 7Z 以及 TXT / EPUB 小说
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          style={{
            backgroundColor: 'var(--sf-modal)',
            borderColor: 'var(--sf-border)',
            color: 'var(--sf-text)',
          }}
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border px-4 py-2 text-xs shadow-xl"
        >
          {toast}
        </div>
      )}
      </div>
    </div>
  );
}
