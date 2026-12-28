import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  List,
  Maximize,
  Minimize,
  Pause,
  Play,
  ScrollText,
  Settings,
  Type,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  NovelDetail,
  NovelFontFamily,
  NovelPageAnim,
  ReadingProgress,
} from '../shared/types';
import { NovelPaginatedView } from './NovelPaginatedView';
import { MobileNovelBars } from './MobileNovelBars';
import { NovelSettingsSheet } from './NovelSettingsSheet';
import { getNovelPaper } from '../themes/novelPapers';
import { isAndroidNative } from '../platform/androidBridge';

interface NovelReaderViewProps {
  book: NovelDetail;
  initialProgress?: ReadingProgress;
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onBack: () => void;
  onOpenSettings: () => void;
}

const FONT_MAP: Record<NovelFontFamily, string> = {
  sans: 'system-ui, -apple-system, "Microsoft YaHei UI", "PingFang SC", sans-serif',
  serif: '"Source Han Serif SC", "Noto Serif SC", "SimSun", "Songti SC", Georgia, serif',
  kai: '"KaiTi", "STKaiti", "BiauKai", serif',
};

export const NovelReaderView: React.FC<NovelReaderViewProps> = ({
  book,
  initialProgress,
  settings,
  onUpdateSettings,
  onBack,
  onOpenSettings,
}) => {
  const isMobile = isAndroidNative() || (typeof window !== 'undefined' && window.innerWidth < 768);
  const startCh = Math.max(
    0,
    Math.min(book.chapters.length - 1, initialProgress?.chapterIndex ?? 0)
  );
  const pageAnim: NovelPageAnim =
    settings.novelPageAnim ?? (settings.novelReadingMode === 'paginated' ? 'cover' : 'scroll');
  const readingMode = pageAnim === 'scroll' ? 'scroll' : 'paginated';
  const paper = getNovelPaper(settings.novelPaperTheme);
  const brightness = settings.novelBrightness ?? 1;
  const eyeCare = Boolean(settings.novelEyeCare);

  const [chapters, setChapters] = useState(book.chapters);
  const [chapterIndex, setChapterIndex] = useState(startCh);
  const [mountedIndices, setMountedIndices] = useState<number[]>([startCh]);
  const [startAtEnd, setStartAtEnd] = useState(false);
  const [toolbarVisible, setToolbarVisible] = useState(!isMobile);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [typoOpen, setTypoOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [autoScrolling, setAutoScrolling] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingAnchorRef = useRef<{ chIdx: number; top: number } | null>(null);
  const tickingRef = useRef<boolean>(false);
  const latestChRef = useRef<number>(startCh);
  const loadingChaptersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    setChapters(book.chapters);
    loadingChaptersRef.current.clear();
  }, [book.id, book.chapters]);

  const ensureChapterLoaded = useCallback(
    (idx: number) => {
      const fetcher = window.stripflow.getNovelChapter;
      if (!fetcher) return;
      if (idx < 0 || idx >= chapters.length) return;
      const existing = chapters[idx];
      if (!existing || existing.paragraphs !== undefined || existing.html !== undefined) return;
      if (loadingChaptersRef.current.has(idx)) return;
      loadingChaptersRef.current.add(idx);
      fetcher(book.id, idx)
        .then((loaded) => {
          setChapters((prev) => {
            if (idx < 0 || idx >= prev.length) return prev;
            const next = [...prev];
            next[idx] = { ...prev[idx], ...loaded };
            return next;
          });
        })
        .catch(() => {})
        .finally(() => {
          loadingChaptersRef.current.delete(idx);
        });
    },
    [book.id, chapters]
  );

  // Prefetch current + adjacent chapters so flipping/scrolling is instant
  useEffect(() => {
    const targets = new Set<number>([
      chapterIndex - 1,
      chapterIndex,
      chapterIndex + 1,
      chapterIndex + 2,
      ...mountedIndices,
    ]);
    targets.forEach((i) => ensureChapterLoaded(i));
  }, [chapterIndex, mountedIndices, ensureChapterLoaded]);

  useEffect(() => {
    latestChRef.current = chapterIndex;
  }, [chapterIndex]);

  const saveProgressNow = useCallback(
    (chIdx: number, scrollY: number) => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      window.stripflow
        .saveProgress({
          bookId: book.id,
          chapterIndex: chIdx,
          pageIndex: chIdx + 1,
          scrollY: Math.round(scrollY),
          zoom: 1,
          widthMode: 'unified',
          updatedAt: Date.now(),
        })
        .catch(() => {});
    },
    [book.id]
  );

  const persistProgress = useCallback(
    (chIdx: number, scrollY: number) => {
      latestChRef.current = chIdx;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        saveProgressNow(chIdx, scrollY);
      }, 220);
    },
    [saveProgressNow]
  );

  const goChapter = useCallback(
    (idx: number, toEnd = false) => {
      const clamped = Math.max(0, Math.min(book.chapters.length - 1, idx));
      pendingAnchorRef.current = null;
      setStartAtEnd(toEnd);
      setMountedIndices([clamped]);
      setChapterIndex(clamped);
      window.scrollTo(0, 0);
      saveProgressNow(clamped, 0);
    },
    [book.chapters.length, saveProgressNow]
  );

  const handleBack = useCallback(() => {
    saveProgressNow(latestChRef.current, readingMode === 'scroll' ? window.scrollY : 0);
    onBack();
  }, [onBack, readingMode, saveProgressNow]);

  const selectPageAnim = useCallback(
    (nextAnim: NovelPageAnim) => {
      setAutoScrolling(false);
      setStartAtEnd(false);
      setMountedIndices([latestChRef.current]);
      onUpdateSettings({
        novelPageAnim: nextAnim,
        novelReadingMode: nextAnim === 'scroll' ? 'scroll' : 'paginated',
      });
      window.scrollTo(0, 0);
    },
    [onUpdateSettings]
  );

  const toggleReadingMode = useCallback(() => {
    selectPageAnim(pageAnim === 'scroll' ? 'cover' : 'scroll');
  }, [pageAnim, selectPageAnim]);

  const toggleNightPaper = useCallback(() => {
    onUpdateSettings({ novelPaperTheme: paper.isDark ? 'parchment' : 'night' });
  }, [onUpdateSettings, paper.isDark]);

  useEffect(() => {
    const savedY = initialProgress?.scrollY ?? 0;
    if (readingMode === 'scroll' && savedY > 0) {
      requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, savedY)));
    }
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        saveProgressNow(latestChRef.current, readingMode === 'scroll' ? window.scrollY : 0);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      saveProgressNow(latestChRef.current, readingMode === 'scroll' ? window.scrollY : 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]);

  // Keep viewport locked to the exact surviving chapter after unloading a distant top chapter
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    if (!anchor) return;
    pendingAnchorRef.current = null;
    const stage = stageRef.current;
    if (!stage) return;
    const el = stage.querySelector(
      `[data-chapter-index="${anchor.chIdx}"]`
    ) as HTMLElement | null;
    if (!el) return;
    const drift = el.getBoundingClientRect().top - anchor.top;
    if (Math.abs(drift) > 1) {
      window.scrollBy(0, drift);
    }
  }, [mountedIndices]);

  useEffect(() => {
    const onReaderBack = (e: Event) => {
      if (typoOpen) {
        e.preventDefault();
        setTypoOpen(false);
        return;
      }
      if (drawerOpen) {
        e.preventDefault();
        setDrawerOpen(false);
        return;
      }
      saveProgressNow(latestChRef.current, readingMode === 'scroll' ? window.scrollY : 0);
    };
    window.addEventListener('stripflow:reader-back', onReaderBack);
    return () => window.removeEventListener('stripflow:reader-back', onReaderBack);
  }, [drawerOpen, readingMode, saveProgressNow, typoOpen]);

  // Continuous multi-chapter vertical scroll tracking + auto-append next chapter
  useEffect(() => {
    if (readingMode !== 'scroll') return;
    const onScroll = () => {
      if (tickingRef.current) return;
      tickingRef.current = true;
      requestAnimationFrame(() => {
        tickingRef.current = false;
        const stage = stageRef.current;
        if (!stage) return;

        const y = window.scrollY;
        const vh = window.innerHeight;
        const totalH = document.documentElement.scrollHeight;

        const children = Array.from(stage.children) as HTMLElement[];
        let activeIdx = mountedIndices[0] ?? 0;
        let activeEl: HTMLElement | null = null;
        for (const el of children) {
          if (el.getBoundingClientRect().top <= vh * 0.4) {
            activeIdx = Number(el.dataset.chapterIndex ?? activeIdx);
            activeEl = el;
          } else {
            break;
          }
        }
        setChapterIndex(activeIdx);
        persistProgress(activeIdx, y);

        // Auto-append next chapter when approaching bottom
        const hi = mountedIndices[mountedIndices.length - 1];
        if (totalH - (y + vh) < 1200 && hi !== undefined && hi < book.chapters.length - 1) {
          setMountedIndices((prev) => (prev.includes(hi + 1) ? prev : [...prev, hi + 1]));
        }

        // Keep at most 5 mounted chapters to bound DOM size
        if (
          !pendingAnchorRef.current &&
          children.length > 5 &&
          activeIdx > (mountedIndices[0] ?? 0)
        ) {
          const first = children[0];
          const anchorEl = activeEl && activeEl !== first ? activeEl : children[1];
          if (first && anchorEl && first.getBoundingClientRect().bottom < -1200) {
            const anchorChIdx = Number(anchorEl.dataset.chapterIndex);
            if (!Number.isNaN(anchorChIdx)) {
              pendingAnchorRef.current = {
                chIdx: anchorChIdx,
                top: anchorEl.getBoundingClientRect().top,
              };
              setMountedIndices((prev) => (prev.length > 1 ? prev.slice(1) : prev));
            }
          }
        }
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, [book.chapters.length, mountedIndices, persistProgress, readingMode]);

  useEffect(() => {
    if (!autoScrolling || readingMode !== 'scroll') return;
    let rafId = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      window.scrollBy(0, settings.autoScrollSpeed * 0.55 * dt);
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [autoScrolling, readingMode, settings.autoScrollSpeed]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (readingMode === 'scroll' && e.key === 'ArrowLeft') {
        e.preventDefault();
        goChapter(chapterIndex - 1);
      } else if (readingMode === 'scroll' && e.key === 'ArrowRight') {
        e.preventDefault();
        goChapter(chapterIndex + 1);
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        setDrawerOpen((v) => !v);
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setToolbarVisible((v) => !v);
      } else if (e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        if (readingMode === 'scroll') setAutoScrolling((v) => !v);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        window.stripflow.toggleFullscreen().then(setIsFullscreen).catch(() => {});
      } else if (e.key === 'Escape') {
        if (drawerOpen) setDrawerOpen(false);
        else if (typoOpen) setTypoOpen(false);
        else handleBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chapterIndex, drawerOpen, goChapter, handleBack, readingMode, typoOpen]);

  const chapter = chapters[chapterIndex];
  const hasSurfaceBg = settings.theme === 'custom' || settings.theme === 'snow';

  const handleScrollAreaClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (typoOpen) {
      setTypoOpen(false);
      return;
    }
    if (isMobile) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const inCenterY = e.clientY >= vh * 0.25 && e.clientY <= vh * 0.75;
      const inCenterX = e.clientX >= vw * 0.18 && e.clientX <= vw * 0.82;
      if (inCenterY && inCenterX) {
        setToolbarVisible((v) => !v);
      } else if (toolbarVisible) {
        setToolbarVisible(false);
      }
      return;
    }
    setToolbarVisible((v) => !v);
  };

  return (
    <div
      className={readingMode === 'paginated' ? 'h-screen w-screen overflow-hidden' : 'min-h-screen w-full pb-24 pt-12 md:pt-16'}
      style={{ backgroundColor: paper.bg, color: paper.text }}
      onClick={readingMode === 'scroll' ? handleScrollAreaClick : undefined}
    >
      {/* Floating Toolbar (Desktop) */}
      <header
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: 'var(--sf-toolbar)',
          borderColor: 'var(--sf-border)',
          color: 'var(--sf-text)',
          paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        }}
        className={`fixed left-0 right-0 top-0 z-30 hidden md:flex items-center gap-2 overflow-x-auto border-b px-3 pb-2 backdrop-blur-md transition-all duration-200 ${
          toolbarVisible ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        <button
          onClick={handleBack}
          style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
          className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs hover:opacity-85"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          书架
        </button>

        <span className="max-w-[180px] truncate text-xs font-medium" title={book.title}>
          {book.title}
        </span>

        <div className="mx-1 h-4 w-px opacity-20 bg-current" />

        <button
          onClick={() => goChapter(chapterIndex - 1)}
          disabled={chapterIndex <= 0}
          style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
          className="rounded-md border p-1 disabled:opacity-35"
          title="上一章 (←)"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <select
          value={chapterIndex}
          onChange={(e) => goChapter(Number(e.target.value))}
          style={{
            backgroundColor: 'var(--sf-input)',
            borderColor: 'var(--sf-border)',
            color: 'var(--sf-text)',
          }}
          className="max-w-[220px] rounded-md border px-2 py-1 text-xs outline-none focus:border-indigo-500"
        >
          {book.chapters.map((ch, idx) => (
            <option key={ch.id} value={idx}>
              {ch.title}
            </option>
          ))}
        </select>

        <button
          onClick={() => goChapter(chapterIndex + 1)}
          disabled={chapterIndex >= book.chapters.length - 1}
          style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
          className="rounded-md border p-1 disabled:opacity-35"
          title="下一章 (→)"
        >
          <ChevronRight className="h-4 w-4" />
        </button>

        <button
          onClick={() => setDrawerOpen((v) => !v)}
          style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
          className="rounded-md border px-2 py-1 text-xs"
          title="目录 (M)"
        >
          <List className="h-3.5 w-3.5" />
        </button>

        <div className="flex-1" />

        <span style={{ color: 'var(--sf-text-muted)' }} className="font-mono text-xs tabular-nums">
          {chapterIndex + 1} / {book.chapters.length} 章
        </span>

        <button
          onClick={toggleReadingMode}
          style={{
            backgroundColor: readingMode === 'paginated' ? 'rgba(99, 102, 241, 0.2)' : 'var(--sf-input)',
            borderColor: readingMode === 'paginated' ? '#6366f1' : 'var(--sf-border)',
          }}
          className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs"
          title="切换竖向滚动 / 横向翻页"
        >
          {readingMode === 'paginated' ? (
            <>
              <BookOpen className="h-3.5 w-3.5 text-indigo-400" />
              左右翻页
            </>
          ) : (
            <>
              <ScrollText className="h-3.5 w-3.5" />
              上下滚动
            </>
          )}
        </button>

        <button
          onClick={() => setTypoOpen((v) => !v)}
          style={{
            backgroundColor: typoOpen ? 'rgba(99, 102, 241, 0.2)' : 'var(--sf-input)',
            borderColor: typoOpen ? '#6366f1' : 'var(--sf-border)',
          }}
          className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs"
          title="排版设置"
        >
          <Type className="h-3.5 w-3.5" />
          排版
        </button>

        <button
          onClick={() => setAutoScrolling((v) => !v)}
          style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
          className={`rounded-md border p-1.5 ${autoScrolling ? 'bg-indigo-600 text-white border-indigo-500' : ''}`}
          title="自动滚动 (A)"
        >
          {autoScrolling ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>

        <button
          onClick={() => window.stripflow.toggleFullscreen().then(setIsFullscreen).catch(() => {})}
          style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
          className="rounded-md border p-1.5"
          title="全屏 (F)"
        >
          {isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
        </button>

        <button
          onClick={onOpenSettings}
          style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
          className="rounded-md border p-1.5"
          title="主题与设置"
        >
          <Settings className="h-3.5 w-3.5" />
        </button>
      </header>

      {/* Mobile Top & Bottom Bars */}
      <MobileNovelBars
        title={book.title}
        chapters={book.chapters}
        chapterIndex={chapterIndex}
        paper={paper}
        pageAnim={pageAnim}
        visible={toolbarVisible && !typoOpen}
        onBack={handleBack}
        onSelectChapter={(idx) => goChapter(idx)}
        onToggleNightPaper={toggleNightPaper}
        onToggleDrawer={() => setDrawerOpen((v) => !v)}
        onOpenNovelSettings={() => {
          setToolbarVisible(false);
          setTypoOpen(true);
        }}
      />

      {/* Tomato-Style Bottom Reading Settings Sheet */}
      <NovelSettingsSheet
        open={typoOpen}
        settings={settings}
        paper={paper}
        pageAnim={pageAnim}
        autoScrolling={autoScrolling}
        onUpdateSettings={onUpdateSettings}
        onSelectPageAnim={selectPageAnim}
        onToggleAutoScroll={() => setAutoScrolling((v) => !v)}
        onClose={() => setTypoOpen(false)}
      />

      {/* Chapter Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-black/50 backdrop-blur-[1px]"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            style={{
              backgroundColor: 'var(--sf-modal)',
              borderColor: 'var(--sf-border)',
              color: 'var(--sf-text)',
            }}
            className="flex h-full w-80 flex-col border-r shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{ borderColor: 'var(--sf-border)' }}
              className="flex items-center justify-between border-b px-4 py-3"
            >
              <span className="text-xs font-semibold">目录（共 {book.chapters.length} 章）</span>
              <button onClick={() => setDrawerOpen(false)} className="rounded p-1 opacity-70 hover:opacity-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {book.chapters.map((ch, idx) => (
                <button
                  key={ch.id}
                  onClick={() => {
                    goChapter(idx);
                    setDrawerOpen(false);
                  }}
                  className={`flex w-full items-center rounded-lg px-3 py-2 text-left text-xs transition ${
                    idx === chapterIndex
                      ? 'bg-indigo-600/20 font-medium text-indigo-400'
                      : 'opacity-80 hover:opacity-100 hover:bg-indigo-500/10'
                  }`}
                >
                  <span className="truncate">{ch.title}</span>
                </button>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* Main Article: Paginated or Seamless Multi-Chapter Scroll */}
      {readingMode === 'paginated' && chapter ? (
        <NovelPaginatedView
          chapter={chapter}
          nextChapterTitle={chapters[chapterIndex + 1]?.title}
          prevChapterTitle={chapters[chapterIndex - 1]?.title}
          chapterIndex={chapterIndex}
          totalChapters={chapters.length}
          startAtEnd={startAtEnd}
          fontFamily={FONT_MAP[settings.novelFontFamily]}
          settings={settings}
          paper={paper}
          pageAnim={pageAnim === 'scroll' ? 'cover' : pageAnim}
          onPrevChapter={() => goChapter(chapterIndex - 1, true)}
          onNextChapter={() => goChapter(chapterIndex + 1, false)}
          onToggleMenu={() => {
            if (typoOpen) setTypoOpen(false);
            else setToolbarVisible((v) => !v);
          }}
        />
      ) : (
        <div ref={stageRef} className="w-full">
          {mountedIndices.map((chIdx, pos) => {
            const ch = chapters[chIdx];
            if (!ch) return null;
            return (
              <article
                key={ch.id}
                data-chapter-index={chIdx}
                style={{
                  maxWidth: `${settings.novelMaxWidthPx}px`,
                  fontSize: `${settings.novelFontSize}px`,
                  lineHeight: settings.novelLineHeight,
                  fontFamily: FONT_MAP[settings.novelFontFamily],
                  backgroundColor: hasSurfaceBg ? 'var(--sf-card)' : 'transparent',
                  borderColor: hasSurfaceBg ? 'var(--sf-border)' : 'transparent',
                }}
                className={`mx-auto px-5 py-6 sm:px-10 ${
                  hasSurfaceBg ? 'rounded-2xl border shadow-xl backdrop-blur-md my-4' : ''
                }`}
              >
                {pos > 0 && (
                  <div
                    style={{ borderColor: 'var(--sf-border)', color: 'var(--sf-text-muted)' }}
                    className="mb-8 flex items-center gap-3 border-t pt-6 text-[11px]"
                  >
                    <span className="h-px flex-1 bg-current opacity-20" />
                    <span>第 {chIdx + 1} 章</span>
                    <span className="h-px flex-1 bg-current opacity-20" />
                  </div>
                )}

                <h1 className="mb-7 text-2xl font-bold tracking-tight leading-snug">
                  {ch.title}
                </h1>

                {ch.html ? (
                  <div
                    className="novel-prose"
                    dangerouslySetInnerHTML={{ __html: ch.html }}
                  />
                ) : (
                  <div className="novel-prose">
                    {(ch.paragraphs ?? []).map((para, idx) => (
                      <p key={idx}>{para}</p>
                    ))}
                  </div>
                )}

                {chIdx === book.chapters.length - 1 && (
                  <div
                    style={{ borderColor: 'var(--sf-border)', color: 'var(--sf-text-muted)' }}
                    className="mt-12 border-t pt-6 text-center text-xs"
                  >
                    — 全书完 —
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      {/* Brightness Dimmer & Eye-Care Warm Filter Overlays */}
      {brightness < 0.99 && (
        <div
          className="pointer-events-none fixed inset-0 z-50 transition-opacity duration-150"
          style={{ backgroundColor: `rgba(0, 0, 0, ${Math.max(0, (1 - brightness) * 0.78)})` }}
        />
      )}
      {eyeCare && (
        <div
          className="pointer-events-none fixed inset-0 z-50"
          style={{
            backgroundColor: paper.isDark ? 'rgba(255, 180, 70, 0.08)' : 'rgba(255, 195, 95, 0.16)',
          }}
        />
      )}
    </div>
  );
};
