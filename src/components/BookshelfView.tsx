import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  BookText,
  CheckSquare,
  Clock,
  FolderPlus,
  Image,
  Layers,
  Library,
  Palette,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import type { AppDataSnapshot, BookKind, BookSummary, ThemeId } from '../shared/types';
import { BookCard } from './BookCard';
import { MobileDrawer } from './MobileDrawer';
import { MergeComicsModal } from './MergeComicsModal';
import { isAndroidNative } from '../platform/androidBridge';

interface BookshelfViewProps {
  snapshot: AppDataSnapshot;
  mode: BookKind;
  onModeChange: (mode: BookKind) => void;
  busy: boolean;
  onSelectTheme: (theme: ThemeId) => void;
  onAddLibrary: () => void;
  onRemoveLibrary: (id: string) => void;
  onRescanLibrary: (id: string) => void;
  onOpenImport: () => void;
  onOpenBook: (bookId: string) => void;
  onRemoveBook: (bookId: string) => void;
  onRenameBook: (bookId: string, title: string) => void;
  onTogglePinBook: (bookId: string) => void;
  onMergeBooks: (bookIds: string[], title: string) => Promise<void>;
  onRevealPath: (targetPath: string) => void;
  onOpenSettings: () => void;
}

type FilterKey = 'all' | 'recent' | string;
type SortKey = 'recent' | 'title' | 'added';

export const BookshelfView: React.FC<BookshelfViewProps> = ({
  snapshot,
  mode,
  onModeChange,
  busy,
  onSelectTheme,
  onAddLibrary,
  onRemoveLibrary,
  onRescanLibrary,
  onOpenImport,
  onOpenBook,
  onRemoveBook,
  onRenameBook,
  onTogglePinBook,
  onMergeBooks,
  onRevealPath,
  onOpenSettings,
}) => {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [sortBy, setSortBy] = useState<SortKey>('recent');
  const [query, setQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [actionBook, setActionBook] = useState<BookSummary | null>(null);
  const [sheetSelectionLocked, setSheetSelectionLocked] = useState(false);
  const [renamingMode, setRenamingMode] = useState(false);
  const [renameInput, setRenameInput] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [mergeOpen, setMergeOpen] = useState(false);
  const isAndroid = isAndroidNative();

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds([]);
    setMergeOpen(false);
  };

  const toggleSelectBook = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const closeActionSheet = () => {
    setActionBook(null);
    setRenamingMode(false);
    setRenameInput('');
  };

  useEffect(() => {
    const onShelfBack = (e: Event) => {
      if (mergeOpen) {
        e.preventDefault();
        setMergeOpen(false);
        return;
      }
      if (actionBook) {
        e.preventDefault();
        closeActionSheet();
        return;
      }
      if (selectMode) {
        e.preventDefault();
        exitSelectMode();
        return;
      }
      if (drawerOpen) {
        e.preventDefault();
        setDrawerOpen(false);
      }
    };
    window.addEventListener('stripflow:shelf-back', onShelfBack);
    return () => window.removeEventListener('stripflow:shelf-back', onShelfBack);
  }, [actionBook, drawerOpen, mergeOpen, selectMode]);

  const comicCount = useMemo(
    () => snapshot.books.filter((b) => b.kind !== 'novel').length,
    [snapshot.books]
  );
  const novelCount = useMemo(
    () => snapshot.books.filter((b) => b.kind === 'novel').length,
    [snapshot.books]
  );

  const isNovelMode = mode === 'novel';

  const modeBooks = useMemo(
    () => snapshot.books.filter((b) => (isNovelMode ? b.kind === 'novel' : b.kind !== 'novel')),
    [snapshot.books, isNovelMode]
  );

  const filteredBooks = useMemo(() => {
    let list = modeBooks;
    if (filter === 'recent') {
      list = list.filter((b) => Boolean(b.lastReadAt || snapshot.progressMap[b.id]));
    } else if (filter !== 'all') {
      list = list.filter((b) => b.libraryId === filter);
    }

    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter((b) => b.title.toLowerCase().includes(q));
    }

    return [...list].sort((a, b) => {
      const aPinned = a.pinnedAt ? 1 : 0;
      const bPinned = b.pinnedAt ? 1 : 0;
      if (bPinned !== aPinned) return bPinned - aPinned;
      if (sortBy === 'title') {
        return a.title.localeCompare(b.title, 'zh-CN', { numeric: true });
      }
      if (sortBy === 'added') {
        return b.addedAt - a.addedAt;
      }
      const aTime = a.lastReadAt ?? snapshot.progressMap[a.id]?.updatedAt ?? 0;
      const bTime = b.lastReadAt ?? snapshot.progressMap[b.id]?.updatedAt ?? 0;
      if (bTime !== aTime) return bTime - aTime;
      if (a.pinnedAt && b.pinnedAt && b.pinnedAt !== a.pinnedAt) {
        return b.pinnedAt - a.pinnedAt;
      }
      return b.addedAt - a.addedAt;
    });
  }, [modeBooks, snapshot.progressMap, filter, query, sortBy]);

  const handleSwitchMode = (next: BookKind) => {
    if (next === mode) return;
    exitSelectMode();
    setFilter('all');
    setQuery('');
    onModeChange(next);
  };

  return (
    <div
      style={{ backgroundColor: 'var(--sf-bg)', color: 'var(--sf-text)' }}
      className="flex h-screen w-screen overflow-hidden"
    >
      {/* Sidebar (desktop) */}
      <aside
        style={{
          backgroundColor: 'var(--sf-sidebar)',
          borderColor: 'var(--sf-border)',
        }}
        className="hidden md:flex w-60 shrink-0 flex-col border-r backdrop-blur-md"
      >
        <div
          style={{ borderColor: 'var(--sf-border)' }}
          className="flex items-center gap-2.5 border-b px-4 py-4"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 font-bold text-white shadow-sm">
            SF
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight">StripFlow</div>
            <div style={{ color: 'var(--sf-text-muted)' }} className="text-[11px]">
              条漫 · 小说一站式阅读器
            </div>
          </div>
        </div>

        {/* Mode Switcher: Comic vs Novel */}
        <div style={{ borderColor: 'var(--sf-border)' }} className="border-b px-3 py-2.5">
          <div
            style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
            className="grid grid-cols-2 gap-1 rounded-xl border p-1"
          >
            <button
              type="button"
              onClick={() => handleSwitchMode('comic')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                !isNovelMode
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              <Image className="h-3.5 w-3.5" />
              漫画
              <span className="text-[10px] opacity-80">{comicCount}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('novel')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                isNovelMode
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              <BookText className="h-3.5 w-3.5" />
              小说
              <span className="text-[10px] opacity-80">{novelCount}</span>
            </button>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-5">
          <div className="space-y-1">
            <button
              onClick={() => setFilter('all')}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
                filter === 'all'
                  ? 'bg-indigo-500/15 text-indigo-400'
                  : 'opacity-75 hover:opacity-100 hover:bg-indigo-500/10'
              }`}
            >
              <BookOpen className="h-4 w-4" />
              <span className="flex-1 text-left">{isNovelMode ? '全部小说' : '全部漫画'}</span>
              <span className="text-[11px] opacity-60">{modeBooks.length}</span>
            </button>
            <button
              onClick={() => setFilter('recent')}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
                filter === 'recent'
                  ? 'bg-indigo-500/15 text-indigo-400'
                  : 'opacity-75 hover:opacity-100 hover:bg-indigo-500/10'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span className="flex-1 text-left">最近阅读</span>
            </button>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-[11px] font-medium uppercase tracking-wider opacity-60">
                {isNovelMode ? '本地小说库' : '本地漫画库'}
              </span>
              <button
                onClick={onAddLibrary}
                disabled={busy}
                title={isNovelMode ? '添加小说库目录' : '添加漫画库目录'}
                className="rounded p-1 opacity-70 hover:bg-indigo-500/15 hover:opacity-100"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
            </div>

            {snapshot.libraries.length === 0 ? (
              <div className="px-2 py-2 text-xs text-zinc-600">
                尚未添加漫画库，点击上方 + 添加根目录
              </div>
            ) : (
              <div className="space-y-1">
                {snapshot.libraries.map((lib) => (
                  <div
                    key={lib.id}
                    className={`group flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition ${
                      filter === lib.id
                        ? 'bg-indigo-500/15 text-indigo-300'
                        : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200'
                    }`}
                  >
                    <button
                      onClick={() => setFilter(lib.id)}
                      className="flex flex-1 items-center gap-2 truncate text-left"
                      title={lib.path}
                    >
                      <Library className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{lib.name}</span>
                    </button>
                    <button
                      onClick={() => onRescanLibrary(lib.id)}
                      title="重新扫描"
                      className="rounded p-1 opacity-0 hover:bg-zinc-700 group-hover:opacity-100"
                    >
                      <RefreshCw className={`h-3 w-3 ${busy ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                      onClick={() => onRemoveLibrary(lib.id)}
                      title="移除此库"
                      className="rounded p-1 opacity-0 hover:bg-rose-600/80 hover:text-white group-hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </nav>

        <div style={{ borderColor: 'var(--sf-border)' }} className="border-t p-3">
          <button
            onClick={onOpenSettings}
            style={{ color: 'var(--sf-text-sub)' }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs hover:bg-indigo-500/10"
          >
            <Settings className="h-4 w-4" />
            主题、设置 & 系统集成
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex flex-1 flex-col overflow-hidden">
        {/* Mobile Top Bar: [Avatar -> Drawer] [漫画 | 小说] [+ 添加] */}
        <div
          style={{
            backgroundColor: 'var(--sf-toolbar)',
            borderColor: 'var(--sf-border)',
            paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
          }}
          className="flex md:hidden items-center justify-between gap-2 border-b px-3.5 pb-2.5 backdrop-blur-md"
        >
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-bold text-white shadow-sm ring-2 ring-indigo-400/35 active:scale-95 transition"
              aria-label="打开菜单与主题设置"
            >
              SF
            </button>
            <div
              style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
              className="flex rounded-lg border p-0.5 text-xs font-medium"
            >
              <button
                type="button"
                onClick={() => handleSwitchMode('comic')}
                className={`rounded-md px-2.5 py-1 transition ${
                  !isNovelMode ? 'bg-indigo-600 text-white shadow-sm' : 'opacity-70'
                }`}
              >
                漫画 ({comicCount})
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('novel')}
                className={`rounded-md px-2.5 py-1 transition ${
                  isNovelMode ? 'bg-indigo-600 text-white shadow-sm' : 'opacity-70'
                }`}
              >
                小说 ({novelCount})
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenImport}
            disabled={busy}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-indigo-600 px-3 text-xs font-medium text-white shadow-sm active:scale-95 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            添加
          </button>
        </div>

        <header
          style={{
            backgroundColor: 'var(--sf-toolbar)',
            borderColor: 'var(--sf-border)',
          }}
          className="flex items-center gap-2 border-b px-3.5 py-2.5 md:gap-2.5 md:px-5 md:py-3.5 backdrop-blur-md"
        >
          <div className="relative flex-1 max-w-md">
            <Search
              style={{ color: 'var(--sf-text-muted)' }}
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isNovelMode ? '搜索小说...' : '搜索漫画...'}
              style={{
                backgroundColor: 'var(--sf-input)',
                borderColor: 'var(--sf-border)',
                color: 'var(--sf-text)',
              }}
              className="w-full rounded-lg border py-1.5 pl-9 pr-3 text-xs outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            style={{
              backgroundColor: 'var(--sf-input)',
              borderColor: 'var(--sf-border)',
              color: 'var(--sf-text)',
            }}
            className="rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
          >
            <option value="recent">按最近阅读</option>
            <option value="title">按标题排序</option>
            <option value="added">按添加时间</option>
          </select>

          <button
            onClick={onOpenSettings}
            title="切换主题 / 自定义背景"
            style={{
              backgroundColor: 'var(--sf-input)',
              borderColor: 'var(--sf-border)',
              color: 'var(--sf-text)',
            }}
            className="hidden md:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:opacity-85"
          >
            <Palette className="h-3.5 w-3.5 text-indigo-500" />
            主题
          </button>

          <button
            onClick={onOpenImport}
            disabled={busy}
            className="hidden md:inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            {isNovelMode ? '添加小说' : '添加漫画'}
          </button>
        </header>

        <div
          style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
          className="flex-1 overflow-y-auto p-3.5 md:p-5"
        >
          {filteredBooks.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div
                style={{ backgroundColor: 'var(--sf-card)', borderColor: 'var(--sf-border)' }}
                className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border text-indigo-500"
              >
                {isNovelMode ? <BookText className="h-7 w-7" /> : <BookOpen className="h-7 w-7" />}
              </div>
              <h2 className="text-base font-medium">
                {modeBooks.length === 0
                  ? isNovelMode
                    ? isAndroid
                      ? '点击下方按钮扫描或添加本地小说'
                      : '拖入 TXT / EPUB 小说文件即可添加到小说书架'
                    : isAndroid
                      ? '点击下方按钮扫描或添加本地漫画'
                      : '拖入漫画文件夹或压缩包即可添加到漫画书架'
                  : isNovelMode
                    ? '没有匹配的小说'
                    : '没有匹配的漫画'}
              </h2>
              <p style={{ color: 'var(--sf-text-muted)' }} className="mt-1.5 max-w-md text-xs">
                {isNovelMode
                  ? '自动识别 UTF-8 / GBK 编码并智能切分章节目录，支持 EPUB 封面与轻小说插图。'
                  : isAndroid
                    ? '支持本地漫画文件夹及 ZIP / CBZ 免解压无缝竖屏阅读，长按封面可从书架移除。'
                    : '支持本地单话/多话目录，以及 ZIP / CBZ / RAR / CBR / 7Z 免解压无缝竖屏阅读。'}
              </p>
              {modeBooks.length === 0 && (
                <div className="mt-5">
                  <button
                    onClick={onOpenImport}
                    className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-6 py-2.5 text-xs font-medium text-white shadow-sm hover:bg-indigo-500"
                  >
                    <Plus className="h-4 w-4" />
                    {isNovelMode ? '添加本地小说' : '添加本地漫画'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {filteredBooks.map((book) => {
                const selIdx = selectedIds.indexOf(book.id);
                return (
                  <BookCard
                    key={book.id}
                    book={book}
                    progress={snapshot.progressMap[book.id]}
                    selectMode={selectMode}
                    selectedOrder={selIdx >= 0 ? selIdx + 1 : 0}
                    onOpen={(id) => {
                      if (selectMode) toggleSelectBook(id);
                      else onOpenBook(id);
                    }}
                    onReveal={onRevealPath}
                    onRemove={onRemoveBook}
                    onLongPress={(b) => {
                      if (selectMode) {
                        toggleSelectBook(b.id);
                        return;
                      }
                      setActionBook(b);
                      setSheetSelectionLocked(true);
                      window.setTimeout(() => setSheetSelectionLocked(false), 400);
                      setRenamingMode(false);
                      setRenameInput(b.title);
                    }}
                  />
                );
              })}

              {!query.trim() && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onOpenImport}
                  style={{
                    backgroundColor: 'var(--sf-card)',
                    borderColor: 'var(--sf-border)',
                  }}
                  className="group flex flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed backdrop-blur-md transition hover:border-indigo-500/70 disabled:opacity-50"
                >
                  <div className="flex aspect-[5/7] w-full flex-col items-center justify-center gap-3 p-4">
                    <div
                      style={{
                        backgroundColor: 'var(--sf-input)',
                        borderColor: 'var(--sf-border)',
                      }}
                      className="flex h-14 w-14 items-center justify-center rounded-full border text-indigo-500 transition group-hover:scale-105 group-hover:border-indigo-500 group-hover:bg-indigo-600 group-hover:text-white"
                    >
                      <Plus className="h-7 w-7" />
                    </div>
                    <span className="text-xs font-medium opacity-80 group-hover:opacity-100">
                      {isNovelMode ? '添加小说' : '添加漫画'}
                    </span>
                  </div>
                </button>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Mobile Left Slide-Out Drawer */}
      <MobileDrawer
        open={drawerOpen}
        mode={mode}
        filter={filter}
        comicCount={comicCount}
        novelCount={novelCount}
        settings={snapshot.settings}
        onClose={() => setDrawerOpen(false)}
        onSelectFilter={(f) => setFilter(f)}
        onSelectTheme={onSelectTheme}
        onOpenImport={onOpenImport}
        onOpenSettings={onOpenSettings}
      />

      {/* Long-Press Book Action Sheet (Rename / Remove) */}
      {actionBook && (
        <div
          className={`fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[2px] md:items-center md:p-4 ${
            sheetSelectionLocked ? 'select-none' : ''
          }`}
          style={
            sheetSelectionLocked
              ? { WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }
              : undefined
          }
          onTouchEnd={() => setSheetSelectionLocked(false)}
          onClick={closeActionSheet}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: 'var(--sf-modal)',
              borderColor: 'var(--sf-border)',
              color: 'var(--sf-text)',
              paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
              ...(sheetSelectionLocked
                ? { WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }
                : {}),
            }}
            className={`w-full max-w-md rounded-t-2xl border-t p-4 shadow-2xl md:rounded-2xl md:border ${
              sheetSelectionLocked ? 'select-none' : ''
            }`}
          >
            {renamingMode ? (
              <div className="space-y-3">
                <div>
                  <div className="text-sm font-semibold">修改备注名称</div>
                  <div style={{ color: 'var(--sf-text-muted)' }} className="mt-0.5 text-xs">
                    仅修改书架显示名，不会改动本地原文件名
                  </div>
                </div>
                <input
                  type="text"
                  autoFocus
                  value={renameInput}
                  onChange={(e) => setRenameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && renameInput.trim()) {
                      const id = actionBook.id;
                      const next = renameInput.trim();
                      closeActionSheet();
                      onRenameBook(id, next);
                    }
                  }}
                  placeholder="输入新的名称或备注..."
                  style={{
                    backgroundColor: 'var(--sf-input)',
                    borderColor: 'var(--sf-border)',
                    color: 'var(--sf-text)',
                    WebkitUserSelect: 'text',
                    userSelect: 'text',
                  }}
                  className="w-full select-text rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRenamingMode(false)}
                    style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
                    className="rounded-xl border py-2.5 text-sm font-medium active:opacity-80"
                  >
                    返回
                  </button>
                  <button
                    type="button"
                    disabled={!renameInput.trim()}
                    onClick={() => {
                      const id = actionBook.id;
                      const next = renameInput.trim();
                      closeActionSheet();
                      onRenameBook(id, next);
                    }}
                    className="rounded-xl bg-indigo-600 py-2.5 text-sm font-medium text-white active:bg-indigo-700 disabled:opacity-40"
                  >
                    保存
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-3 px-1">
                  <div className="truncate text-sm font-semibold">{actionBook.title}</div>
                  <div style={{ color: 'var(--sf-text-muted)' }} className="mt-0.5 text-xs">
                    改名与删除均不影响本地原文件
                  </div>
                </div>
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      const id = actionBook.id;
                      closeActionSheet();
                      onTogglePinBook(id);
                    }}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-medium active:opacity-85 ${
                      actionBook.pinnedAt
                        ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                        : 'bg-amber-500 text-zinc-950'
                    }`}
                  >
                    {actionBook.pinnedAt ? (
                      <>
                        <PinOff className="h-4 w-4" />
                        取消置顶
                      </>
                    ) : (
                      <>
                        <Pin className="h-4 w-4" />
                        置顶到最前
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenameInput(actionBook.title);
                      setRenamingMode(true);
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-sm font-medium text-white active:bg-indigo-700"
                  >
                    <Pencil className="h-4 w-4" />
                    改名 / 备注
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const id = actionBook.id;
                      closeActionSheet();
                      setSelectMode(true);
                      setSelectedIds([id]);
                    }}
                    style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border py-3 text-sm font-medium active:opacity-80"
                  >
                    <CheckSquare className="h-4 w-4 text-indigo-500" />
                    {isNovelMode ? '多选批量管理' : '多选管理 / 合并漫画'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const id = actionBook.id;
                      closeActionSheet();
                      onRemoveBook(id);
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 py-3 text-sm font-medium text-white active:bg-rose-700"
                  >
                    <Trash2 className="h-4 w-4" />
                    从书架删除
                  </button>
                  <button
                    type="button"
                    onClick={closeActionSheet}
                    style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
                    className="w-full rounded-xl border py-3 text-sm font-medium active:opacity-80"
                  >
                    取消
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {/* Multi-Select Floating Bottom Bar */}
      {selectMode && (
        <div
          style={{
            backgroundColor: 'var(--sf-modal)',
            borderColor: 'var(--sf-border)',
            color: 'var(--sf-text)',
            paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
          }}
          className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-between gap-2 border-t px-4 pt-3 shadow-2xl backdrop-blur-md"
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exitSelectMode}
              style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
              className="rounded-lg border px-3 py-2 text-xs font-medium active:opacity-80"
            >
              取消
            </button>
            <span className="text-xs font-medium">已选 {selectedIds.length} 项</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => {
                const toRemove = [...selectedIds];
                exitSelectMode();
                toRemove.forEach((id) => onRemoveBook(id));
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600/90 px-3 py-2 text-xs font-medium text-white active:bg-rose-700 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              删除
            </button>

            {!isNovelMode && (
              <button
                type="button"
                disabled={selectedIds.length < 2}
                onClick={() => setMergeOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm active:bg-indigo-700 disabled:opacity-40"
              >
                <Layers className="h-3.5 w-3.5" />
                合并漫画 ({selectedIds.length})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Merge & Reorder Comics Modal */}
      {mergeOpen && (
        <MergeComicsModal
          initialBooks={selectedIds
            .map((id) => snapshot.books.find((b) => b.id === id))
            .filter((b): b is BookSummary => Boolean(b))}
          onConfirm={async (orderedIds, title) => {
            await onMergeBooks(orderedIds, title);
            exitSelectMode();
          }}
          onClose={() => setMergeOpen(false)}
        />
      )}
    </div>
  );
};
