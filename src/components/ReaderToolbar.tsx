import React from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  List,
  Maximize,
  Minimize,
  Pause,
  Play,
  Settings,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ComicChapter, WidthMode } from '../shared/types';

interface ReaderToolbarProps {
  title: string;
  chapters: ComicChapter[];
  currentChapterIndex: number;
  currentPage: number;
  currentTotalPages: number;
  zoom: number;
  widthMode: WidthMode;
  visible: boolean;
  isFullscreen: boolean;
  autoScrolling: boolean;
  drawerOpen: boolean;
  onBack: () => void;
  onSelectChapter: (index: number) => void;
  onZoomChange: (next: number) => void;
  onWidthModeChange: (mode: WidthMode) => void;
  onToggleFullscreen: () => void;
  onToggleAutoScroll: () => void;
  onToggleDrawer: () => void;
  onOpenSettings: () => void;
}

const WIDTH_MODES: [WidthMode, string][] = [
  ['unified', '统一宽'],
  ['original', '原图宽'],
  ['fit', '满屏宽'],
];

export const ReaderToolbar: React.FC<ReaderToolbarProps> = ({
  title,
  chapters,
  currentChapterIndex,
  currentPage,
  currentTotalPages,
  zoom,
  widthMode,
  visible,
  isFullscreen,
  autoScrolling,
  drawerOpen,
  onBack,
  onSelectChapter,
  onZoomChange,
  onWidthModeChange,
  onToggleFullscreen,
  onToggleAutoScroll,
  onToggleDrawer,
  onOpenSettings,
}) => {
  return (
    <>
      <header
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: 'var(--sf-toolbar)',
          borderColor: 'var(--sf-border)',
          color: 'var(--sf-text)',
          paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        }}
        className={`fixed left-0 right-0 top-0 z-30 hidden md:flex items-center gap-2 overflow-x-auto border-b px-3 pb-2 backdrop-blur-md transition-all duration-200 ${
          visible ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        <button
          onClick={onBack}
          title="返回书架 (Esc)"
          className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          书架
        </button>

        <span className="max-w-[180px] truncate text-xs font-medium text-zinc-200" title={title}>
          {title}
        </span>

        <div className="mx-1 h-4 w-px bg-zinc-800" />

        <button
          onClick={() => onSelectChapter(currentChapterIndex - 1)}
          disabled={currentChapterIndex <= 0}
          title="上一话 (←)"
          className="rounded-md border border-zinc-800 bg-zinc-900 p-1 text-zinc-200 hover:bg-zinc-800 disabled:opacity-35"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <select
          value={currentChapterIndex}
          onChange={(e) => onSelectChapter(Number(e.target.value))}
          className="max-w-[200px] rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200 outline-none focus:border-indigo-500"
        >
          {chapters.map((ch, idx) => (
            <option key={ch.id} value={idx}>
              {ch.name}{ch.pageCount > 0 ? ` (${ch.pageCount}页)` : ''}
            </option>
          ))}
        </select>

        <button
          onClick={() => onSelectChapter(currentChapterIndex + 1)}
          disabled={currentChapterIndex >= chapters.length - 1}
          title="下一话 (→)"
          className="rounded-md border border-zinc-800 bg-zinc-900 p-1 text-zinc-200 hover:bg-zinc-800 disabled:opacity-35"
        >
          <ChevronRight className="h-4 w-4" />
        </button>

        <button
          onClick={onToggleDrawer}
          title="章节目录 (M)"
          className={`rounded-md border px-2 py-1 text-xs ${
            drawerOpen
              ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
              : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
          }`}
        >
          <List className="h-3.5 w-3.5" />
        </button>

        <div className="flex-1" />

        <span className="font-mono text-xs tabular-nums text-zinc-400">
          {currentTotalPages > 0 ? `${currentPage} / ${currentTotalPages} 页` : ''}
        </span>

        <div className="hidden sm:flex overflow-hidden rounded-md border border-zinc-800 bg-zinc-900">
          {WIDTH_MODES.map(([mode, label]) => (
            <button
              key={mode}
              onClick={() => onWidthModeChange(mode)}
              className={`px-2 py-1 text-[11px] transition ${
                widthMode === mode
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => onZoomChange(zoom / 1.1)}
            title="缩小 (-)"
            className="rounded-md border border-zinc-800 bg-zinc-900 p-1 text-zinc-300 hover:bg-zinc-800"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => onZoomChange(1)}
            title="重置缩放 (0)"
            className="min-w-[44px] rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-1 font-mono text-[11px] text-zinc-300 hover:bg-zinc-800"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            onClick={() => onZoomChange(zoom * 1.1)}
            title="放大 (+)"
            className="rounded-md border border-zinc-800 bg-zinc-900 p-1 text-zinc-300 hover:bg-zinc-800"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          onClick={onToggleAutoScroll}
          title="自动滚动 (A)"
          className={`rounded-md border p-1.5 ${
            autoScrolling
              ? 'border-indigo-500 bg-indigo-600 text-white'
              : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
          }`}
        >
          {autoScrolling ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>

        <button
          onClick={onToggleFullscreen}
          title="全屏 (F)"
          className="rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800"
        >
          {isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
        </button>

        <button
          onClick={onOpenSettings}
          title="阅读设置"
          className="rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800"
        >
          <Settings className="h-3.5 w-3.5" />
        </button>
      </header>

      {/* Chapter Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-black/50 backdrop-blur-[1px]"
          onClick={onToggleDrawer}
        >
          <aside
            style={{
              backgroundColor: 'var(--sf-modal)',
              borderColor: 'var(--sf-border)',
              color: 'var(--sf-text)',
            }}
            className="flex h-full w-72 flex-col border-r shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
              <span className="text-xs font-semibold text-zinc-200">
                章节目录（共 {chapters.length} 话）
              </span>
              <button
                onClick={onToggleDrawer}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {chapters.map((ch, idx) => (
                <button
                  key={ch.id}
                  onClick={() => {
                    onSelectChapter(idx);
                    onToggleDrawer();
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${
                    idx === currentChapterIndex
                      ? 'bg-indigo-600/20 font-medium text-indigo-300'
                      : 'text-zinc-300 hover:bg-zinc-800/70'
                  }`}
                >
                  <span className="truncate pr-2">{ch.name}</span>
                  <span className="shrink-0 font-mono text-[11px] text-zinc-500">
                    {ch.pageCount > 0 ? `${ch.pageCount}p` : ''}
                  </span>
                </button>
              ))}
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
