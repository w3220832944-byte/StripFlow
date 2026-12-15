import React from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  List,
  Moon,
  Settings,
  Sun,
} from 'lucide-react';
import type { NovelChapter, NovelPageAnim } from '../shared/types';
import type { NovelPaperPreset } from '../themes/novelPapers';

interface MobileNovelBarsProps {
  title: string;
  chapters: NovelChapter[];
  chapterIndex: number;
  paper: NovelPaperPreset;
  pageAnim: NovelPageAnim;
  visible: boolean;
  onBack: () => void;
  onSelectChapter: (index: number) => void;
  onToggleNightPaper: () => void;
  onToggleDrawer: () => void;
  onOpenNovelSettings: () => void;
}

const ANIM_SHORT: Record<NovelPageAnim, string> = {
  cover: '覆盖',
  slide: '平移',
  scroll: '上下',
  none: '无动画',
};

export const MobileNovelBars: React.FC<MobileNovelBarsProps> = ({
  title,
  chapters,
  chapterIndex,
  paper,
  pageAnim,
  visible,
  onBack,
  onSelectChapter,
  onToggleNightPaper,
  onToggleDrawer,
  onOpenNovelSettings,
}) => {
  const total = Math.max(1, chapters.length);
  const currentTitle = chapters[chapterIndex]?.title ?? '';

  return (
    <>
      {/* Top Bar */}
      <header
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: paper.panelBg,
          borderColor: paper.panelBorder,
          color: paper.text,
          paddingTop: 'max(0.6rem, env(safe-area-inset-top))',
        }}
        className={`fixed left-0 right-0 top-0 z-30 flex md:hidden items-center gap-2.5 border-b px-3 pb-3 backdrop-blur-md transition-all duration-200 ${
          visible ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          onClick={onBack}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full active:opacity-70"
          aria-label="返回书架"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium leading-tight">{title}</div>
          {currentTitle && (
            <div style={{ color: paper.muted }} className="truncate text-[11px]">
              {currentTitle}
            </div>
          )}
        </div>

        <span
          style={{ backgroundColor: paper.panelSurface, color: paper.muted }}
          className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] tabular-nums"
        >
          {chapterIndex + 1}/{total}
        </span>
      </header>

      {/* Bottom Bar */}
      <footer
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: paper.panelBg,
          borderColor: paper.panelBorder,
          color: paper.text,
          paddingBottom: 'max(0.65rem, env(safe-area-inset-bottom))',
        }}
        className={`fixed bottom-0 left-0 right-0 z-30 flex md:hidden flex-col gap-3 border-t px-4 pt-3 backdrop-blur-md transition-all duration-200 ${
          visible ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        {/* Chapter Slider Row */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={chapterIndex <= 0}
            onClick={() => onSelectChapter(chapterIndex - 1)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full active:opacity-70 disabled:opacity-30"
            aria-label="上一章"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <input
            type="range"
            min={0}
            max={Math.max(0, total - 1)}
            value={chapterIndex}
            onChange={(e) => onSelectChapter(Number(e.target.value))}
            style={{ backgroundColor: paper.panelSurface }}
            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full accent-amber-600"
          />

          <button
            type="button"
            disabled={chapterIndex >= total - 1}
            onClick={() => onSelectChapter(chapterIndex + 1)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full active:opacity-70 disabled:opacity-30"
            aria-label="下一章"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Action Buttons Row */}
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={onToggleDrawer}
            className="flex flex-col items-center gap-1 rounded-lg py-1.5 active:opacity-70"
          >
            <List className="h-5 w-5" />
            <span className="text-[11px]">目录</span>
          </button>

          <button
            type="button"
            onClick={onToggleNightPaper}
            className="flex flex-col items-center gap-1 rounded-lg py-1.5 active:opacity-70"
          >
            {paper.isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            <span className="text-[11px]">{paper.isDark ? '日间' : '夜间'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenNovelSettings}
            className="flex flex-col items-center gap-1 rounded-lg py-1.5 active:opacity-70"
          >
            <Settings className="h-5 w-5" />
            <span className="text-[11px]">设置 · {ANIM_SHORT[pageAnim]}</span>
          </button>
        </div>
      </footer>
    </>
  );
};
