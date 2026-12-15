import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AppSettings, NovelChapter, NovelPageAnim } from '../shared/types';
import type { NovelPaperPreset } from '../themes/novelPapers';

interface NovelPaginatedViewProps {
  chapter: NovelChapter;
  nextChapterTitle?: string;
  prevChapterTitle?: string;
  chapterIndex: number;
  totalChapters: number;
  startAtEnd: boolean;
  fontFamily: string;
  settings: AppSettings;
  paper: NovelPaperPreset;
  pageAnim: Exclude<NovelPageAnim, 'scroll'>;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  onToggleMenu: () => void;
}

function formatClock(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const NovelPaginatedView: React.FC<NovelPaginatedViewProps> = ({
  chapter,
  nextChapterTitle,
  prevChapterTitle,
  chapterIndex,
  totalChapters,
  startAtEnd,
  fontFamily,
  settings,
  paper,
  pageAnim,
  onPrevChapter,
  onNextChapter,
  onToggleMenu,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const touchRef = useRef<{ x: number; y: number; t: number; locked: 'h' | 'v' | null } | null>(null);
  const movedRef = useRef(false);
  const animTimerRef = useRef<number | null>(null);

  const [dims, setDims] = useState({ w: 0, h: 0 });
  const [pageIdx, setPageIdx] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [dragX, setDragX] = useState(0);
  const [animating, setAnimating] = useState(false);
  const [clock, setClock] = useState(formatClock);

  useEffect(() => {
    const id = window.setInterval(() => setClock(formatClock()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setDims({ w: Math.floor(rect.width), h: Math.floor(rect.height) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const content = measureRef.current;
    if (!content || dims.w <= 0) return;
    const calc = () => {
      const count = Math.max(1, Math.round(content.scrollWidth / dims.w));
      setTotalPages(count);
      setPageIdx((prev) => (startAtEnd ? count - 1 : Math.min(prev, count - 1)));
    };
    calc();
    const raf = requestAnimationFrame(calc);
    return () => cancelAnimationFrame(raf);
  }, [
    chapter.id,
    chapter.paragraphs?.length,
    chapter.html?.length,
    startAtEnd,
    dims.w,
    dims.h,
    settings.novelFontSize,
    settings.novelLineHeight,
    settings.novelFontFamily,
  ]);

  useEffect(() => {
    if (!startAtEnd) setPageIdx(0);
    setDragX(0);
    setAnimating(false);
  }, [chapter.id, startAtEnd]);

  const finishTurn = useCallback(
    (dir: 'next' | 'prev') => {
      if (dir === 'next') {
        if (pageIdx < totalPages - 1) setPageIdx((p) => p + 1);
        else if (chapterIndex < totalChapters - 1) onNextChapter();
      } else {
        if (pageIdx > 0) setPageIdx((p) => p - 1);
        else if (chapterIndex > 0) onPrevChapter();
      }
      setAnimating(false);
      setDragX(0);
    },
    [pageIdx, totalPages, chapterIndex, totalChapters, onNextChapter, onPrevChapter]
  );

  const triggerTurn = useCallback(
    (dir: 'next' | 'prev') => {
      if (dir === 'next' && pageIdx >= totalPages - 1 && chapterIndex >= totalChapters - 1) return;
      if (dir === 'prev' && pageIdx <= 0 && chapterIndex <= 0) return;
      if (animTimerRef.current) window.clearTimeout(animTimerRef.current);

      if (pageAnim === 'none' || dims.w <= 0) {
        finishTurn(dir);
        return;
      }
      setAnimating(true);
      setDragX(dir === 'next' ? -dims.w : dims.w);
      animTimerRef.current = window.setTimeout(() => finishTurn(dir), 220);
    },
    [pageIdx, totalPages, chapterIndex, totalChapters, pageAnim, dims.w, finishTurn]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        triggerTurn('next');
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        triggerTurn('prev');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [triggerTurn]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (animating) return;
    const t = e.touches[0];
    touchRef.current = { x: t.clientX, y: t.clientY, t: Date.now(), locked: null };
    movedRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const s = touchRef.current;
    if (!s || animating) return;
    const t = e.touches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (!s.locked && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      s.locked = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
    }
    if (s.locked !== 'h') return;
    movedRef.current = true;
    if (pageAnim === 'none') return;
    if (dx < 0 && pageIdx >= totalPages - 1 && chapterIndex >= totalChapters - 1) return;
    if (dx > 0 && pageIdx <= 0 && chapterIndex <= 0) return;
    setDragX(dx);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const s = touchRef.current;
    touchRef.current = null;
    if (!s || s.locked !== 'h') return;
    const dx = e.changedTouches[0].clientX - s.x;
    const dt = Math.max(1, Date.now() - s.t);
    const velocity = Math.abs(dx) / dt;
    const threshold = Math.max(40, dims.w * 0.16);
    if (Math.abs(dx) > threshold || (velocity > 0.35 && Math.abs(dx) > 20)) {
      triggerTurn(dx < 0 ? 'next' : 'prev');
    } else if (dragX !== 0) {
      setAnimating(true);
      setDragX(0);
      animTimerRef.current = window.setTimeout(() => setAnimating(false), 200);
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (movedRef.current || animating) {
      movedRef.current = false;
      return;
    }
    const vw = window.innerWidth;
    if (e.clientX < vw * 0.3) triggerTurn('prev');
    else if (e.clientX > vw * 0.7) triggerTurn('next');
    else onToggleMenu();
  };

  const renderChapterColumns = (targetIdx: number, attachMeasureRef = false) => (
    <div
      ref={attachMeasureRef ? measureRef : undefined}
      style={{
        height: `${dims.h}px`,
        columnWidth: `${dims.w}px`,
        columnGap: '0px',
        columnFill: 'auto',
        fontSize: `${settings.novelFontSize}px`,
        lineHeight: settings.novelLineHeight,
        fontFamily,
        transform: `translate3d(-${targetIdx * dims.w}px, 0, 0)`,
      }}
      className="w-full"
    >
      <div className="select-text px-5 md:px-12" style={{ WebkitUserSelect: 'text', userSelect: 'text' }}>
        <h1 className="mb-5 text-xl font-bold leading-snug tracking-tight">{chapter.title}</h1>
        {chapter.html ? (
          <div className="novel-prose" dangerouslySetInnerHTML={{ __html: chapter.html }} />
        ) : (
          <div className="novel-prose">
            {(chapter.paragraphs ?? []).map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const renderChapterHintCard = (label: string, title?: string) => (
    <div className="flex h-full w-full flex-col items-center justify-center px-8 text-center">
      <div style={{ color: paper.muted }} className="text-xs tracking-widest">
        {label}
      </div>
      {title && <div className="mt-2 text-base font-semibold leading-snug">{title}</div>}
    </div>
  );

  const transitionCss = animating ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
  const isCover = pageAnim === 'cover';
  const showCoverNext = isCover && dragX < 0;
  const showCoverPrev = isCover && dragX > 0;

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onClick={handleClick}
      style={{
        backgroundColor: paper.bg,
        color: paper.text,
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.6rem, env(safe-area-inset-bottom))',
      }}
      className="fixed inset-0 flex flex-col overflow-hidden"
    >
      {/* Top Chapter Header */}
      <div
        style={{ color: paper.muted }}
        className="flex shrink-0 items-center justify-between px-5 pb-1.5 text-[11px]"
      >
        <span className="truncate">{chapter.title}</span>
        <span className="shrink-0 pl-3 tabular-nums">
          {chapterIndex + 1}/{totalChapters} 章
        </span>
      </div>

      {/* Paginated Stage */}
      <div ref={viewportRef} className="relative flex-1 overflow-hidden">
        {dims.w > 0 && dims.h > 0 && (
          <>
            {pageAnim === 'slide' ? (
              <div
                style={{
                  transform: `translate3d(${dragX}px, 0, 0)`,
                  transition: transitionCss,
                }}
                className="h-full w-full"
              >
                {renderChapterColumns(pageIdx, true)}
              </div>
            ) : (
              <>
                {/* Bottom revealed page (for cover animation) */}
                {showCoverNext && (
                  <div
                    style={{ backgroundColor: paper.bg }}
                    className="absolute inset-0 z-10 overflow-hidden"
                  >
                    {pageIdx < totalPages - 1
                      ? renderChapterColumns(pageIdx + 1)
                      : renderChapterHintCard('下一章', nextChapterTitle)}
                  </div>
                )}

                {/* Current page layer */}
                <div
                  style={{
                    backgroundColor: paper.bg,
                    transform: showCoverNext ? `translate3d(${dragX}px, 0, 0)` : 'none',
                    transition: showCoverNext ? transitionCss : 'none',
                    boxShadow: showCoverNext ? '12px 0 28px rgba(0, 0, 0, 0.28)' : 'none',
                  }}
                  className="absolute inset-0 z-20 overflow-hidden"
                >
                  {renderChapterColumns(pageIdx, true)}
                </div>

                {/* Sliding-in previous page layer (for right drag in cover mode) */}
                {showCoverPrev && (
                  <div
                    style={{
                      backgroundColor: paper.bg,
                      transform: `translate3d(${-dims.w + dragX}px, 0, 0)`,
                      transition: transitionCss,
                      boxShadow: '12px 0 28px rgba(0, 0, 0, 0.28)',
                    }}
                    className="absolute inset-0 z-30 overflow-hidden"
                  >
                    {pageIdx > 0
                      ? renderChapterColumns(pageIdx - 1)
                      : renderChapterHintCard('上一章', prevChapterTitle)}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* Bottom Status Footer (Page + Clock) */}
      <div
        style={{ color: paper.muted }}
        className="flex shrink-0 items-center justify-between px-5 pt-1.5 text-[11px] tabular-nums"
      >
        <span>
          第 {pageIdx + 1} / {totalPages} 页
        </span>
        <span>{clock}</span>
      </div>
    </div>
  );
};
