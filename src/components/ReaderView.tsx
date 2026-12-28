import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type {
  AppSettings,
  BookDetail,
  ReadingProgress,
  WidthMode,
} from '../shared/types';
import { ReaderToolbar } from './ReaderToolbar';
import { MobileReaderBars } from './MobileReaderBars';
import { isAndroidNative } from '../platform/androidBridge';

interface ReaderViewProps {
  book: BookDetail;
  initialProgress?: ReadingProgress;
  settings: AppSettings;
  onBack: () => void;
  onOpenSettings: () => void;
}

export const ReaderView: React.FC<ReaderViewProps> = ({
  book,
  initialProgress,
  settings,
  onBack,
  onOpenSettings,
}) => {
  const isMobile = isAndroidNative() || (typeof window !== 'undefined' && window.innerWidth < 768);
  const startCh = Math.max(
    0,
    Math.min(book.chapters.length - 1, initialProgress?.chapterIndex ?? 0)
  );
  const targetRestorePage = Math.max(1, initialProgress?.pageIndex ?? 1);

  const [chapters, setChapters] = useState(book.chapters);
  const [mountedIndices, setMountedIndices] = useState<number[]>([startCh]);
  const [curChapter, setCurChapter] = useState<number>(startCh);
  const [curPage, setCurPage] = useState<number>(targetRestorePage);
  const [zoom, setZoom] = useState<number>(initialProgress?.zoom ?? 1);
  const [widthMode, setWidthMode] = useState<WidthMode>(
    initialProgress?.widthMode ?? settings.defaultWidthMode
  );
  const [toolbarVisible, setToolbarVisible] = useState<boolean>(!isMobile);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [autoScrolling, setAutoScrolling] = useState<boolean>(false);
  const [showTip, setShowTip] = useState<boolean>(true);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const pendingAnchorRef = useRef<{ chIdx: number; top: number } | null>(null);
  const tickingRef = useRef<boolean>(false);
  const saveTimerRef = useRef<number | null>(null);
  const loadingChaptersRef = useRef<Set<number>>(new Set());
  const restoringRef = useRef<boolean>(targetRestorePage > 1 || (initialProgress?.scrollY ?? 0) > 0);
  const latestRef = useRef({ chIdx: startCh, pageIdx: targetRestorePage, zoom: initialProgress?.zoom ?? 1, widthMode: initialProgress?.widthMode ?? settings.defaultWidthMode });

  useEffect(() => {
    setChapters(book.chapters);
    loadingChaptersRef.current.clear();
  }, [book.id, book.chapters]);

  const ensureChapterLoaded = useCallback(
    (idx: number) => {
      const fetcher = window.stripflow.getComicChapter;
      if (!fetcher) return;
      if (idx < 0 || idx >= chapters.length) return;
      const existing = chapters[idx];
      if (!existing || existing.pages !== undefined) return;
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

  // Prefetch current + adjacent chapters so scrolling/jumping is seamless
  useEffect(() => {
    const targets = new Set<number>([
      curChapter - 1,
      curChapter,
      curChapter + 1,
      curChapter + 2,
      ...mountedIndices,
    ]);
    targets.forEach((i) => ensureChapterLoaded(i));
  }, [curChapter, mountedIndices, ensureChapterLoaded]);

  useEffect(() => {
    latestRef.current = { chIdx: curChapter, pageIdx: curPage, zoom, widthMode };
  }, [curChapter, curPage, zoom, widthMode]);

  const clampZoom = (z: number) => Math.max(0.3, Math.min(3, Number(z.toFixed(3))));

  const saveProgressNow = useCallback(
    (override?: { chIdx: number; pageIdx: number; zoom: number; widthMode: WidthMode }) => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const cur = override ?? latestRef.current;
      window.stripflow
        .saveProgress({
          bookId: book.id,
          chapterIndex: cur.chIdx,
          pageIndex: cur.pageIdx,
          scrollY: Math.round(window.scrollY),
          zoom: cur.zoom,
          widthMode: cur.widthMode,
          updatedAt: Date.now(),
        })
        .catch(() => {});
    },
    [book.id]
  );

  const persistProgress = useCallback(
    (chIdx: number, pageIdx: number, z: number, wm: WidthMode) => {
      latestRef.current = { chIdx, pageIdx, zoom: z, widthMode: wm };
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        saveProgressNow({ chIdx, pageIdx, zoom: z, widthMode: wm });
      }, 220);
    },
    [saveProgressNow]
  );

  const handleBack = useCallback(() => {
    if (!restoringRef.current) saveProgressNow();
    onBack();
  }, [onBack, saveProgressNow]);

  const scrollToPageInActiveChapter = useCallback((pageNum: number) => {
    const stage = stageRef.current;
    if (!stage) return false;
    const img = stage.querySelector(
      `section[data-chapter-index="${latestRef.current.chIdx}"] img[data-page-index="${pageNum}"]`
    ) as HTMLImageElement | null;
    if (!img) return false;
    img.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'start' });
    return true;
  }, []);

  const jumpToChapter = useCallback(
    (idx: number) => {
      restoringRef.current = false;
      const clamped = Math.max(0, Math.min(chapters.length - 1, idx));
      pendingAnchorRef.current = null;
      setMountedIndices([clamped]);
      setCurChapter(clamped);
      setCurPage(1);
      window.scrollTo(0, 0);
      persistProgress(clamped, 1, zoom, widthMode);
    },
    [chapters.length, persistProgress, zoom, widthMode]
  );

  const seekToPage = useCallback(
    (pageNum: number) => {
      restoringRef.current = false;
      const maxP = chapters[curChapter]?.pageCount ?? 1;
      const clamped = Math.max(1, Math.min(maxP, pageNum));
      setCurPage(clamped);
      scrollToPageInActiveChapter(clamped);
      persistProgress(curChapter, clamped, zoom, widthMode);
    },
    [chapters, curChapter, persistProgress, scrollToPageInActiveChapter, widthMode, zoom]
  );

  // Restore saved page/scroll reliably as images decode
  useEffect(() => {
    const tipTimer = window.setTimeout(() => setShowTip(false), isMobile ? 2500 : 6000);
    const stopRestore = () => {
      restoringRef.current = false;
    };
    window.addEventListener('touchstart', stopRestore, { passive: true, once: true });
    window.addEventListener('wheel', stopRestore, { passive: true, once: true });

    let intervalId: number | null = null;
    let endTimerId: number | null = null;
    if (restoringRef.current) {
      const attemptRestore = () => {
        if (!restoringRef.current) return;
        if (targetRestorePage > 1) {
          scrollToPageInActiveChapter(targetRestorePage);
        } else if ((initialProgress?.scrollY ?? 0) > 0) {
          window.scrollTo(0, initialProgress!.scrollY);
        }
      };
      requestAnimationFrame(() => requestAnimationFrame(attemptRestore));
      intervalId = window.setInterval(attemptRestore, 140);
      endTimerId = window.setTimeout(() => {
        restoringRef.current = false;
        if (intervalId) window.clearInterval(intervalId);
      }, 1600);
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && !restoringRef.current) {
        saveProgressNow();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(tipTimer);
      if (intervalId) window.clearInterval(intervalId);
      if (endTimerId) window.clearTimeout(endTimerId);
      window.removeEventListener('touchstart', stopRestore);
      window.removeEventListener('wheel', stopRestore);
      document.removeEventListener('visibilitychange', onVisibility);
      if (!restoringRef.current) saveProgressNow();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]);

  // Handle Android system back gesture
  useEffect(() => {
    const onReaderBack = (e: Event) => {
      if (drawerOpen) {
        e.preventDefault();
        setDrawerOpen(false);
        return;
      }
      if (!restoringRef.current) saveProgressNow();
    };
    window.addEventListener('stripflow:reader-back', onReaderBack);
    return () => window.removeEventListener('stripflow:reader-back', onReaderBack);
  }, [drawerOpen, saveProgressNow]);

  // Keep viewport locked to the exact surviving chapter after unloading a top chapter.
  // Measuring the actual visual drift (newTop - oldTop) avoids double-subtracting when
  // Chromium's built-in scroll anchoring has already adjusted scrollY.
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    if (!anchor) return;
    pendingAnchorRef.current = null;
    const stage = stageRef.current;
    if (!stage) return;
    const el = stage.querySelector(
      `section[data-chapter-index="${anchor.chIdx}"]`
    ) as HTMLElement | null;
    if (!el) return;
    const drift = el.getBoundingClientRect().top - anchor.top;
    if (Math.abs(drift) > 1) {
      window.scrollBy(0, drift);
    }
  }, [mountedIndices]);

  // Scroll tracking, continuous next-chapter append & sliding-window DOM unload
  useEffect(() => {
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

        let page = 1;
        if (activeEl) {
          const imgs = activeEl.querySelectorAll('img');
          const mid = vh * 0.5;
          for (let k = 0; k < imgs.length; k++) {
            if (imgs[k].getBoundingClientRect().top <= mid) page = k + 1;
            else break;
          }
        }

        setCurChapter(activeIdx);
        setCurPage(page);
        if (!restoringRef.current) {
          persistProgress(activeIdx, page, zoom, widthMode);
        }

        // Append next chapter when approaching bottom (wait until current tail chapter has loaded)
        const hi = mountedIndices[mountedIndices.length - 1];
        if (
          totalH - (y + vh) < settings.preloadDistancePx &&
          hi !== undefined &&
          hi < chapters.length - 1 &&
          chapters[hi]?.pages !== undefined
        ) {
          setMountedIndices((prev) =>
            prev.includes(hi + 1) ? prev : [...prev, hi + 1]
          );
        }

        // Unload distant top chapter to keep memory bounded
        if (
          !pendingAnchorRef.current &&
          children.length > settings.maxMountedChapters &&
          activeIdx > (mountedIndices[0] ?? 0)
        ) {
          const first = children[0];
          const anchorEl = activeEl && activeEl !== first ? activeEl : children[1];
          if (
            first &&
            anchorEl &&
            first.getBoundingClientRect().bottom < -settings.preloadDistancePx
          ) {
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
    return () => window.removeEventListener('scroll', onScroll);
  }, [
    chapters,
    mountedIndices,
    persistProgress,
    settings.maxMountedChapters,
    settings.preloadDistancePx,
    widthMode,
    zoom,
  ]);

  // Auto-scroll loop
  useEffect(() => {
    if (!autoScrolling) return;
    let rafId = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      window.scrollBy(0, settings.autoScrollSpeed * dt);
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [autoScrolling, settings.autoScrollSpeed]);

  // Keyboard & Ctrl+Wheel shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const k = e.key;
      if (k === 'ArrowLeft') {
        e.preventDefault();
        jumpToChapter(curChapter - 1);
      } else if (k === 'ArrowRight') {
        e.preventDefault();
        jumpToChapter(curChapter + 1);
      } else if (k === '+' || k === '=') {
        e.preventDefault();
        setZoom((z) => clampZoom(z * 1.1));
      } else if (k === '-') {
        e.preventDefault();
        setZoom((z) => clampZoom(z / 1.1));
      } else if (k === '0') {
        e.preventDefault();
        setZoom(1);
      } else if (k === 'h' || k === 'H') {
        e.preventDefault();
        setToolbarVisible((v) => !v);
      } else if (k === 'm' || k === 'M') {
        e.preventDefault();
        setDrawerOpen((v) => !v);
      } else if (k === 'a' || k === 'A') {
        e.preventDefault();
        setAutoScrolling((v) => !v);
      } else if (k === 'f' || k === 'F') {
        e.preventDefault();
        window.stripflow.toggleFullscreen().then(setIsFullscreen).catch(() => {});
      } else if (k === 'Escape') {
        if (drawerOpen) setDrawerOpen(false);
        else handleBack();
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoom((z) => clampZoom(e.deltaY < 0 ? z * 1.08 : z / 1.08));
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('wheel', onWheel);
    };
  }, [curChapter, drawerOpen, jumpToChapter, onBack]);

  const activeChapter = chapters[curChapter];

  const getChapterWidthStyle = (naturalWidth: number): React.CSSProperties => {
    if (widthMode === 'fit') {
      return { width: `${Math.min(100, 100 * zoom)}vw`, maxWidth: '100vw' };
    }
    const base = widthMode === 'original' ? naturalWidth : settings.unifiedWidthPx;
    return { width: `${Math.round(base * zoom)}px`, maxWidth: '100vw' };
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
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

  const cycleWidthMode = () => {
    const order: WidthMode[] = ['fit', 'unified', 'original'];
    const next = order[(order.indexOf(widthMode) + 1) % order.length];
    setWidthMode(next);
    persistProgress(curChapter, curPage, zoom, next);
  };

  return (
    <div
      className="min-h-screen w-full"
      style={{ backgroundColor: 'var(--sf-bg)', color: 'var(--sf-text)' }}
      onClick={handleStageClick}
    >
      <ReaderToolbar
        title={book.title}
        chapters={chapters}
        currentChapterIndex={curChapter}
        currentPage={curPage}
        currentTotalPages={activeChapter?.pageCount ?? 0}
        zoom={zoom}
        widthMode={widthMode}
        visible={toolbarVisible}
        isFullscreen={isFullscreen}
        autoScrolling={autoScrolling}
        drawerOpen={drawerOpen}
        onBack={handleBack}
        onSelectChapter={jumpToChapter}
        onZoomChange={(next) => {
          const z = clampZoom(next);
          setZoom(z);
          persistProgress(curChapter, curPage, z, widthMode);
        }}
        onWidthModeChange={(mode) => {
          setWidthMode(mode);
          persistProgress(curChapter, curPage, zoom, mode);
        }}
        onToggleFullscreen={() => {
          window.stripflow.toggleFullscreen().then(setIsFullscreen).catch(() => {});
        }}
        onToggleAutoScroll={() => setAutoScrolling((v) => !v)}
        onToggleDrawer={() => setDrawerOpen((v) => !v)}
        onOpenSettings={onOpenSettings}
      />

      <MobileReaderBars
        title={book.title}
        chapters={chapters}
        currentChapterIndex={curChapter}
        currentPage={curPage}
        currentTotalPages={activeChapter?.pageCount ?? 0}
        widthMode={widthMode}
        visible={toolbarVisible}
        autoScrolling={autoScrolling}
        onBack={handleBack}
        onSelectChapter={jumpToChapter}
        onSeekPage={seekToPage}
        onCycleWidthMode={cycleWidthMode}
        onToggleAutoScroll={() => setAutoScrolling((v) => !v)}
        onToggleDrawer={() => setDrawerOpen((v) => !v)}
        onOpenSettings={onOpenSettings}
      />

      <div ref={stageRef} className="strip-stage">
        {mountedIndices.map((chIdx) => {
          const ch = chapters[chIdx];
          if (!ch) return null;
          return (
            <section
              key={ch.id}
              data-chapter-index={chIdx}
              className="strip-chapter flex flex-col"
              style={{
                ...getChapterWidthStyle(ch.width),
                gap: `${settings.imageGapPx}px`,
              }}
            >
              {chapters.length > 1 && (
                <div
                  style={{
                    backgroundColor: 'var(--sf-toolbar)',
                    borderColor: 'var(--sf-border)',
                    color: 'var(--sf-text-sub)',
                  }}
                  className="border-y py-2 text-center text-xs tracking-[0.2em] leading-normal backdrop-blur-sm"
                >
                  {ch.name}
                </div>
              )}
              {ch.pages === undefined ? (
                <div
                  style={{ color: 'var(--sf-text-muted)' }}
                  className="flex min-h-[45vh] items-center justify-center gap-2 text-xs leading-normal"
                >
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
                  <span>正在加载章节...</span>
                </div>
              ) : (
                ch.pages.map((page, pIdx) => {
                  const pageNum = pIdx + 1;
                  const eager = chIdx === startCh && pageNum <= targetRestorePage + 3;
                  return (
                    <img
                      key={`${ch.id}-${pIdx}`}
                      data-page-index={pageNum}
                      src={page.url}
                      alt={page.name}
                      loading={eager ? 'eager' : 'lazy'}
                      decoding="async"
                      onLoad={() => {
                        if (restoringRef.current && chIdx === startCh && pageNum <= targetRestorePage) {
                          scrollToPageInActiveChapter(targetRestorePage);
                        }
                      }}
                    />
                  );
                })
              )}
            </section>
          );
        })}
      </div>

      {showTip && (
        isMobile ? (
          <div className="pointer-events-none fixed bottom-8 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/75 px-4 py-1.5 text-[11px] text-zinc-200 backdrop-blur-sm">
            点击屏幕中间区域呼出菜单
          </div>
        ) : (
          <div className="pointer-events-none fixed bottom-3 right-3 z-20 rounded-md bg-black/80 px-3 py-1.5 text-[11px] text-zinc-400 backdrop-blur-sm">
            ←/→ 切话 · +/- 或 Ctrl+滚轮 缩放 · A 自动滚动 · F 全屏 · 点击页面显隐顶栏
          </div>
        )
      )}
    </div>
  );
};
