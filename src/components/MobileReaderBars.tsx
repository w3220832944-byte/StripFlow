import React from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  List,
  Maximize2,
  Pause,
  Play,
  Settings,
} from 'lucide-react';
import type { ComicChapter, WidthMode } from '../shared/types';

interface MobileReaderBarsProps {
  title: string;
  chapters: ComicChapter[];
  currentChapterIndex: number;
  currentPage: number;
  currentTotalPages: number;
  widthMode: WidthMode;
  visible: boolean;
  autoScrolling: boolean;
  onBack: () => void;
  onSelectChapter: (index: number) => void;
  onSeekPage: (page: number) => void;
  onCycleWidthMode: () => void;
  onToggleAutoScroll: () => void;
  onToggleDrawer: () => void;
  onOpenSettings: () => void;
}

const WIDTH_LABELS: Record<WidthMode, string> = {
  fit: '满屏宽',
  unified: '统一宽',
  original: '原图宽',
};

export const MobileReaderBars: React.FC<MobileReaderBarsProps> = ({
  title,
  chapters,
  currentChapterIndex,
  currentPage,
  currentTotalPages,
  widthMode,
  visible,
  autoScrolling,
  onBack,
  onSelectChapter,
  onSeekPage,
  onCycleWidthMode,
  onToggleAutoScroll,
  onToggleDrawer,
  onOpenSettings,
}) => {
  const safeTotal = Math.max(1, currentTotalPages);
  const safePage = Math.max(1, Math.min(safeTotal, currentPage));
  const chapterName = chapters[currentChapterIndex]?.name;
  const hasMultiChapters = chapters.length > 1;

  return (
    <>
      {/* Top Bar */}
      <header
        onClick={(e) => e.stopPropagation()}
        style={{
          paddingTop: 'max(0.6rem, env(safe-area-inset-top))',
        }}
        className={`fixed left-0 right-0 top-0 z-30 flex md:hidden items-center gap-2.5 bg-[#1b1b1f]/95 px-3 pb-3 text-zinc-100 backdrop-blur-md border-b border-white/10 transition-all duration-200 ${
          visible ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          onClick={onBack}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full active:bg-white/10"
          aria-label="返回书架"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium leading-tight">{title}</div>
          {hasMultiChapters && chapterName && (
            <div className="truncate text-[11px] text-zinc-400">{chapterName}</div>
          )}
        </div>

        <span className="shrink-0 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] tabular-nums text-zinc-300">
          {safePage}/{safeTotal}
        </span>
      </header>

      {/* Bottom Bar */}
      <footer
        onClick={(e) => e.stopPropagation()}
        style={{
          paddingBottom: 'max(0.65rem, env(safe-area-inset-bottom))',
        }}
        className={`fixed bottom-0 left-0 right-0 z-30 flex md:hidden flex-col gap-3 bg-[#1b1b1f]/95 px-4 pt-3 text-zinc-100 backdrop-blur-md border-t border-white/10 transition-all duration-200 ${
          visible ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        {/* Page Slider Row */}
        <div className="flex items-center gap-2.5">
          {hasMultiChapters && (
            <button
              type="button"
              disabled={currentChapterIndex <= 0}
              onClick={() => onSelectChapter(currentChapterIndex - 1)}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-300 active:bg-white/10 disabled:opacity-30"
              aria-label="上一话"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}

          <span className="w-7 text-right text-xs tabular-nums text-zinc-300">{safePage}</span>

          <input
            type="range"
            min={1}
            max={safeTotal}
            value={safePage}
            onChange={(e) => onSeekPage(Number(e.target.value))}
            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-zinc-600 accent-indigo-500"
          />

          <span className="w-7 text-left text-xs tabular-nums text-zinc-400">{safeTotal}</span>

          {hasMultiChapters && (
            <button
              type="button"
              disabled={currentChapterIndex >= chapters.length - 1}
              onClick={() => onSelectChapter(currentChapterIndex + 1)}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-300 active:bg-white/10 disabled:opacity-30"
              aria-label="下一话"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Action Buttons Row */}
        <div className="grid grid-cols-4 gap-1">
          <button
            type="button"
            onClick={onToggleDrawer}
            className="flex flex-col items-center gap-1 rounded-lg py-1.5 text-zinc-200 active:bg-white/10"
          >
            <List className="h-5 w-5" />
            <span className="text-[11px]">章节</span>
          </button>

          <button
            type="button"
            onClick={onCycleWidthMode}
            className="flex flex-col items-center gap-1 rounded-lg py-1.5 text-zinc-200 active:bg-white/10"
          >
            <Maximize2 className="h-5 w-5" />
            <span className="text-[11px]">{WIDTH_LABELS[widthMode]}</span>
          </button>

          <button
            type="button"
            onClick={onToggleAutoScroll}
            className={`flex flex-col items-center gap-1 rounded-lg py-1.5 active:bg-white/10 ${
              autoScrolling ? 'text-indigo-400' : 'text-zinc-200'
            }`}
          >
            {autoScrolling ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
            <span className="text-[11px]">{autoScrolling ? '暂停滚动' : '自动滚动'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex flex-col items-center gap-1 rounded-lg py-1.5 text-zinc-200 active:bg-white/10"
          >
            <Settings className="h-5 w-5" />
            <span className="text-[11px]">设置</span>
          </button>
        </div>
      </footer>
    </>
  );
};
