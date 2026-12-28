import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  BookText,
  Check,
  Eye,
  EyeOff,
  FolderSearch,
  HardDrive,
  Image,
  Loader2,
  RotateCcw,
  ShieldBan,
  Square,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  AppSettings,
  AutoScanProgress,
  BookKind,
  DiscoveredItem,
  ScanQuickTargets,
} from '../shared/types';
import {
  getPathBaseName,
  isPathBlacklisted,
  normalizeScanPath,
} from '../shared/scanFilter';
import { isAndroidNative } from '../platform/androidBridge';

interface AutoScanPanelProps {
  mode: BookKind;
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onImportSelected: (paths: string[]) => Promise<void>;
  onBusyChange?: (busy: boolean) => void;
}

const CJK_RE = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/;
const TECH_LOWER_RE = /^[a-z0-9_.-]+$/;
const LICENSE_LIKE_RE = /(?:license|notice|copyright|thirdparty|readme|changelog|manual|guide)/i;

function getDisplayScore(item: DiscoveredItem): number {
  let score = 0;

  // Dedicated book/comic formats always rank highest
  if (item.sourceType === 'epub') score += 50;
  if (item.reason.includes('专用漫画包') || item.reason.includes('多话漫画目录')) score += 45;

  // Clear CJK / formatted book titles rank high
  if (CJK_RE.test(item.title)) {
    score += 40;
  } else if (/[《》「」【】\s]/.test(item.title) && !LICENSE_LIKE_RE.test(item.title)) {
    score += 20;
  } else if (TECH_LOWER_RE.test(item.title)) {
    score -= 25;
  }

  if (LICENSE_LIKE_RE.test(item.title)) score -= 40;

  // Larger novels (> 200KB) are much more likely to be real books
  if (item.kind === 'novel' && item.sourceType === 'txt' && (item.sizeBytes ?? 0) >= 200 * 1024) {
    score += 15;
  }

  // Already-in-shelf items sink slightly below new discoveries of the same tier
  if (item.alreadyInShelf) score -= 5;

  return score;
}

function isRecommendedForAutoCheck(item: DiscoveredItem): boolean {
  if (item.alreadyInShelf) return false;
  if (item.sourceType === 'epub') return true;
  if (item.kind === 'comic') return true;
  // For TXT, auto-check clear book titles; leave generic lowercase English txt unchecked
  return !LICENSE_LIKE_RE.test(item.title) && (CJK_RE.test(item.title) || !TECH_LOWER_RE.test(item.title));
}

export const AutoScanPanel: React.FC<AutoScanPanelProps> = ({
  mode,
  settings,
  onUpdateSettings,
  onImportSelected,
  onBusyChange,
}) => {
  const isNovel = mode === 'novel';
  const [quickTargets, setQuickTargets] = useState<ScanQuickTargets>({
    drives: [],
    commonDirs: [],
  });
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<AutoScanProgress | null>(null);
  const [items, setItems] = useState<DiscoveredItem[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [managingBlacklist, setManagingBlacklist] = useState(false);
  const [undoBanner, setUndoBanner] = useState<{
    message: string;
    prevBlacklist: string[];
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const hideInShelf = Boolean(settings.scanHideInShelf);
  const hideBlacklisted = settings.scanHideBlacklisted ?? true;
  const blacklist = useMemo(() => settings.scanBlacklist ?? [], [settings.scanBlacklist]);
  const blacklistKeys = useMemo(
    () => blacklist.map(normalizeScanPath).filter(Boolean),
    [blacklist]
  );

  useEffect(() => {
    window.stripflow.getScanQuickTargets().then(setQuickTargets).catch(() => {});
    return window.stripflow.onAutoScanProgress(setProgress);
  }, []);

  useEffect(() => {
    onBusyChange?.(scanning || importing);
  }, [scanning, importing, onBusyChange]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const showUndo = (message: string, prevBlacklist: string[]) => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    setUndoBanner({ message, prevBlacklist });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoBanner(null);
      undoTimerRef.current = null;
    }, 5000);
  };

  const handleUndoBlacklist = async () => {
    if (!undoBanner) return;
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    const prev = undoBanner.prevBlacklist;
    setUndoBanner(null);
    await onUpdateSettings({ scanBlacklist: prev });
  };

  const addToBlacklist = async (pathsToAdd: string[], singleTitle?: string) => {
    const existingKeys = new Set(blacklistKeys);
    const additions: string[] = [];
    for (const p of pathsToAdd) {
      const k = normalizeScanPath(p);
      if (k && !existingKeys.has(k)) {
        existingKeys.add(k);
        additions.push(p);
      }
    }
    if (additions.length === 0) return;

    const prev = [...blacklist];
    const next = [...additions, ...blacklist];
    const addedKeySet = new Set(additions.map(normalizeScanPath));

    setSelected((prevSel) => {
      const nextSel = new Set(prevSel);
      for (const s of prevSel) {
        if (addedKeySet.has(normalizeScanPath(s))) nextSel.delete(s);
      }
      return nextSel;
    });

    await onUpdateSettings({ scanBlacklist: next });
    showUndo(
      singleTitle
        ? `已拉黑「${singleTitle}」`
        : `已将 ${additions.length} 项加入扫描黑名单`,
      prev
    );
  };

  const removeFromBlacklist = async (targetPath: string) => {
    const targetKey = normalizeScanPath(targetPath);
    const next = blacklist.filter((entry) => {
      const k = normalizeScanPath(entry);
      return (
        k !== targetKey &&
        !targetKey.startsWith(`${k}/`) &&
        !targetKey.startsWith(`${k}\\`)
      );
    });
    if (next.length === blacklist.length) return;
    await onUpdateSettings({ scanBlacklist: next });
  };

  const clearBlacklist = async () => {
    if (blacklist.length === 0) return;
    const prev = [...blacklist];
    await onUpdateSettings({ scanBlacklist: [] });
    showUndo(`已清空 ${prev.length} 条黑名单记录`, prev);
  };

  const toggleHideInShelf = async () => {
    await onUpdateSettings({ scanHideInShelf: !hideInShelf });
  };

  const toggleHideBlacklisted = async () => {
    await onUpdateSettings({ scanHideBlacklisted: !hideBlacklisted });
  };

  const startScan = async (dirs: string[], maxDepth = 6) => {
    if (dirs.length === 0) return;
    setScanning(true);
    setManagingBlacklist(false);
    setItems(null);
    setProgress({ scanningDir: dirs[0], scannedDirs: 0, foundCount: 0 });
    try {
      const found = await window.stripflow.startAutoScan({
        rootDirs: dirs,
        includeComicFolders: !isNovel,
        includeArchives: !isNovel,
        includeNovels: isNovel,
        maxDepth,
      });
      const sorted = [...found].sort((a, b) => {
        const diff = getDisplayScore(b) - getDisplayScore(a);
        if (diff !== 0) return diff;
        return a.title.localeCompare(b.title, 'zh-CN', { numeric: true });
      });
      setItems(sorted);
      setSelected(
        new Set(
          sorted
            .filter(
              (i) =>
                !isPathBlacklisted(i.path, blacklistKeys) &&
                isRecommendedForAutoCheck(i)
            )
            .map((i) => i.path)
        )
      );
    } finally {
      setScanning(false);
    }
  };

  const pickCustomAndScan = async () => {
    const dir = await window.stripflow.pickScanDirectory();
    if (dir) await startScan([dir], 6);
  };

  const annotatedItems = useMemo(() => {
    return (items ?? []).map((item) => ({
      item,
      blacklisted: isPathBlacklisted(item.path, blacklistKeys),
    }));
  }, [items, blacklistKeys]);

  const inShelfCount = useMemo(
    () => annotatedItems.filter(({ item }) => item.alreadyInShelf).length,
    [annotatedItems]
  );

  const blacklistedHitCount = useMemo(
    () => annotatedItems.filter(({ blacklisted }) => blacklisted).length,
    [annotatedItems]
  );

  const visibleEntries = useMemo(() => {
    return annotatedItems.filter(({ item, blacklisted }) => {
      if (hideInShelf && item.alreadyInShelf) return false;
      if (hideBlacklisted && blacklisted) return false;
      return true;
    });
  }, [annotatedItems, hideInShelf, hideBlacklisted]);

  const selectableVisible = useMemo(
    () =>
      visibleEntries.filter(
        ({ item, blacklisted }) => !item.alreadyInShelf && !blacklisted
      ),
    [visibleEntries]
  );

  const toggleItem = (p: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  const selectAll = (check: boolean) => {
    if (!items) return;
    setSelected(
      check ? new Set(selectableVisible.map(({ item }) => item.path)) : new Set()
    );
  };

  const handleImport = async () => {
    const paths = Array.from(selected).filter(
      (p) => !isPathBlacklisted(p, blacklistKeys)
    );
    if (paths.length === 0) return;
    setImporting(true);
    try {
      await onImportSelected(paths);
    } finally {
      setImporting(false);
    }
  };

  const renderUndoBanner = () =>
    undoBanner ? (
      <div
        style={{
          backgroundColor: 'var(--sf-input)',
          borderColor: 'var(--sf-border)',
        }}
        className="mx-3 mb-2 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs shadow-sm"
      >
        <span className="truncate">{undoBanner.message}</span>
        <button
          type="button"
          onClick={handleUndoBlacklist}
          className="shrink-0 inline-flex items-center gap-1 rounded-md bg-indigo-500/15 px-2.5 py-1 text-[11px] font-medium text-indigo-400 hover:bg-indigo-500/25"
        >
          <RotateCcw className="h-3 w-3" />
          撤销
        </button>
      </div>
    ) : null;

  if (scanning) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
        <Loader2 className="h-9 w-9 animate-spin text-indigo-500" />
        <div className="text-sm font-medium">
          正在扫描 · 已遍历 {progress?.scannedDirs ?? 0} 个目录 · 发现 {progress?.foundCount ?? 0} 本
        </div>
        <div
          style={{ color: 'var(--sf-text-muted)' }}
          className="max-w-full truncate font-mono text-[11px]"
        >
          {progress?.scanningDir}
        </div>
        <button
          onClick={() => window.stripflow.cancelAutoScan()}
          className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-5 py-2 text-xs font-medium text-white hover:bg-rose-500"
        >
          <Square className="h-3 w-3" />
          停止扫描
        </button>
      </div>
    );
  }

  if (managingBlacklist) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden">
        <div
          style={{ borderColor: 'var(--sf-border)' }}
          className="flex items-center justify-between gap-2 border-b px-4 py-2.5 text-xs"
        >
          <button
            type="button"
            onClick={() => setManagingBlacklist(false)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium text-indigo-400 hover:bg-indigo-500/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回
          </button>
          <span className="font-semibold">
            扫描黑名单 ({blacklist.length})
          </span>
          {blacklist.length > 0 ? (
            <button
              type="button"
              onClick={clearBlacklist}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-rose-400 hover:bg-rose-500/10"
            >
              <Trash2 className="h-3 w-3" />
              清空
            </button>
          ) : (
            <span className="w-12" />
          )}
        </div>

        {blacklist.length === 0 ? (
          <div
            style={{ color: 'var(--sf-text-muted)' }}
            className="flex flex-1 flex-col items-center justify-center gap-2.5 px-8 text-center text-xs"
          >
            <ShieldBan className="h-8 w-8 opacity-40" />
            <div>黑名单还是空的</div>
            <div className="max-w-xs text-[11px] leading-relaxed opacity-80">
              在扫描结果里点击某一项右侧的「拉黑」，之后扫描漫画或小说时就会自动隐藏它。
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/30 px-3 py-1.5">
            {blacklist.map((p) => (
              <div
                key={p}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-xs"
              >
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-rose-500/15 text-rose-400">
                  <Ban className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{getPathBaseName(p)}</div>
                  <div
                    style={{ color: 'var(--sf-text-muted)' }}
                    className="truncate font-mono text-[10px]"
                    title={p}
                  >
                    {p}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeFromBlacklist(p)}
                  style={{
                    backgroundColor: 'var(--sf-input)',
                    borderColor: 'var(--sf-border)',
                  }}
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium hover:border-indigo-500 hover:text-indigo-400"
                >
                  <RotateCcw className="h-3 w-3" />
                  移出
                </button>
              </div>
            ))}
          </div>
        )}

        {renderUndoBanner()}
      </div>
    );
  }

  if (items === null) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 text-center overflow-y-auto py-4">
        <div
          style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
          className="max-w-md rounded-2xl border px-5 py-4 text-xs leading-relaxed"
        >
          <p style={{ color: 'var(--sf-text-sub)' }}>
            {isNovel
              ? '智能扫描会自动遍历本地磁盘，找出 TXT 与 EPUB 小说文件，并自动排除系统日志与说明文档，方便你快速导入本地书。'
              : '智能扫描会自动遍历本地磁盘，识别本地漫画文件夹与 ZIP / CBZ / RAR / CBR / 7Z 漫画压缩包，并自动过滤普通照片、截图与表情包。'}
          </p>
        </div>

        <button
          disabled={quickTargets.drives.length === 0}
          onClick={() => startScan(quickTargets.drives, 6)}
          className="inline-flex items-center gap-2 rounded-full bg-indigo-600 px-10 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:opacity-40"
        >
          <HardDrive className="h-4 w-4" />
          {isAndroidNative() ? '开始全机扫描' : '开始全盘扫描'}
        </button>

        <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
          <button
            disabled={quickTargets.commonDirs.length === 0}
            onClick={() => startScan(quickTargets.commonDirs, 5)}
            style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
            className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 hover:border-indigo-500"
          >
            <Zap className="h-3.5 w-3.5 text-amber-500" />
            {isAndroidNative() ? '下载 / 文档 / 微信 / QQ' : '桌面 / 下载 / 文档'}
          </button>

          {!isAndroidNative() &&
            quickTargets.drives.map((drv) => (
              <button
                key={drv}
                onClick={() => startScan([drv], 6)}
                style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
                className="rounded-full border px-3 py-1.5 font-mono text-[11px] hover:border-indigo-500"
              >
                仅扫 {drv}
              </button>
            ))}

          <button
            onClick={pickCustomAndScan}
            style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
            className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 hover:border-indigo-500"
          >
            <FolderSearch className="h-3.5 w-3.5" />
            指定目录
          </button>
        </div>

        {/* Pre-scan Filter Preferences & Blacklist Manager */}
        <div
          style={{ borderColor: 'var(--sf-border)' }}
          className="flex flex-wrap items-center justify-center gap-2 border-t pt-4 text-[11px]"
        >
          <button
            type="button"
            onClick={toggleHideInShelf}
            style={{
              backgroundColor: hideInShelf ? 'rgba(99, 102, 241, 0.16)' : 'var(--sf-input)',
              borderColor: hideInShelf ? '#6366f1' : 'var(--sf-border)',
            }}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-medium transition ${
              hideInShelf ? 'text-indigo-400' : 'opacity-80 hover:opacity-100'
            }`}
          >
            {hideInShelf ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            不显示已在书架
          </button>

          <button
            type="button"
            onClick={() => setManagingBlacklist(true)}
            style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
            className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-medium opacity-85 transition hover:border-rose-500/60 hover:opacity-100"
          >
            <ShieldBan className="h-3.5 w-3.5 text-rose-400" />
            扫描黑名单
            {blacklist.length > 0 && (
              <span className="rounded-full bg-rose-500/20 px-1.5 py-0.2 text-[10px] text-rose-400">
                {blacklist.length}
              </span>
            )}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Header & Filter Bar */}
      <div
        style={{ borderColor: 'var(--sf-border)' }}
        className="space-y-2 border-b px-4 py-2.5 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            {visibleEntries.length !== items.length ? (
              <>
                显示 <strong>{visibleEntries.length}</strong> / {items.length} 本{isNovel ? '小说' : '漫画'}
              </>
            ) : (
              <>
                共发现 <strong>{items.length}</strong> 本{isNovel ? '小说' : '漫画'}
              </>
            )}
          </span>
          <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
            <button onClick={() => setItems(null)} className="opacity-70 hover:underline">
              重新扫描
            </button>
            {selectableVisible.length > 0 && (
              <>
                <button onClick={() => selectAll(true)} className="text-indigo-400 hover:underline">
                  全选
                </button>
                <button onClick={() => selectAll(false)} className="opacity-70 hover:underline">
                  取消全选
                </button>
              </>
            )}
            {selected.size > 0 && (
              <button
                type="button"
                onClick={() => addToBlacklist(Array.from(selected))}
                className="inline-flex items-center gap-0.5 text-rose-400 hover:underline"
              >
                <Ban className="h-3 w-3" />
                拉黑已选 ({selected.size})
              </button>
            )}
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={toggleHideInShelf}
            style={{
              backgroundColor: hideInShelf ? 'rgba(99, 102, 241, 0.16)' : 'var(--sf-input)',
              borderColor: hideInShelf ? '#6366f1' : 'var(--sf-border)',
            }}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium transition ${
              hideInShelf ? 'text-indigo-400' : 'opacity-75 hover:opacity-100'
            }`}
          >
            {hideInShelf ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            隐藏已在书架
            {inShelfCount > 0 && <span className="opacity-80">({inShelfCount})</span>}
          </button>

          <button
            type="button"
            onClick={toggleHideBlacklisted}
            style={{
              backgroundColor: hideBlacklisted ? 'rgba(244, 63, 94, 0.14)' : 'var(--sf-input)',
              borderColor: hideBlacklisted ? 'rgba(244, 63, 94, 0.5)' : 'var(--sf-border)',
            }}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium transition ${
              hideBlacklisted ? 'text-rose-400' : 'opacity-75 hover:opacity-100'
            }`}
          >
            <Ban className="h-3 w-3" />
            隐藏黑名单
            {blacklistedHitCount > 0 && <span className="opacity-80">({blacklistedHitCount})</span>}
          </button>

          <button
            type="button"
            onClick={() => setManagingBlacklist(true)}
            style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium opacity-75 transition hover:border-indigo-500 hover:opacity-100"
          >
            <ShieldBan className="h-3 w-3" />
            黑名单 ({blacklist.length})
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div
          style={{ color: 'var(--sf-text-muted)' }}
          className="flex flex-1 flex-col items-center justify-center gap-3 text-xs"
        >
          <span>未发现符合条件的本地{isNovel ? '小说' : '漫画'}。</span>
          <button
            onClick={() => setItems(null)}
            className="rounded-full bg-indigo-600 px-5 py-1.5 text-white hover:bg-indigo-500"
          >
            换个范围再扫
          </button>
        </div>
      ) : visibleEntries.length === 0 ? (
        <div className="flex flex-1 flex-col">
          <div
            style={{ color: 'var(--sf-text-muted)' }}
            className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-xs"
          >
            <span>
              已发现的 {items.length} 项均已被过滤
              {inShelfCount > 0 && hideInShelf ? `（${inShelfCount} 本已在书架` : ''}
              {inShelfCount > 0 && hideInShelf && blacklistedHitCount > 0 && hideBlacklisted ? '，' : ''}
              {blacklistedHitCount > 0 && hideBlacklisted
                ? `${inShelfCount > 0 && hideInShelf ? '' : '（'}${blacklistedHitCount} 项在黑名单`
                : ''}
              {(inShelfCount > 0 && hideInShelf) || (blacklistedHitCount > 0 && hideBlacklisted)
                ? '）'
                : ''}
            </span>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {hideInShelf && inShelfCount > 0 && (
                <button
                  type="button"
                  onClick={toggleHideInShelf}
                  style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
                  className="rounded-full border px-4 py-1.5 text-xs hover:border-indigo-500"
                >
                  显示已在书架
                </button>
              )}
              {hideBlacklisted && blacklistedHitCount > 0 && (
                <button
                  type="button"
                  onClick={toggleHideBlacklisted}
                  style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
                  className="rounded-full border px-4 py-1.5 text-xs hover:border-rose-500"
                >
                  显示黑名单项
                </button>
              )}
              <button
                type="button"
                onClick={() => setItems(null)}
                className="rounded-full bg-indigo-600 px-4 py-1.5 text-white hover:bg-indigo-500"
              >
                重新扫描
              </button>
            </div>
          </div>
          {renderUndoBanner()}
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/30 px-2.5 py-1">
            {visibleEntries.map(({ item, blacklisted }) => {
              const disabled = Boolean(item.alreadyInShelf || blacklisted);
              return (
                <div
                  key={item.path}
                  className={`flex items-center gap-2 rounded-lg px-2 py-2.5 text-xs transition hover:bg-indigo-500/10 ${
                    disabled ? 'opacity-55' : ''
                  }`}
                >
                  <label
                    className={`flex min-w-0 flex-1 items-center gap-2.5 ${
                      disabled ? 'cursor-default' : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={!disabled && selected.has(item.path)}
                      onChange={() => toggleItem(item.path)}
                      className="accent-indigo-500"
                    />
                    <div
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
                        blacklisted
                          ? 'bg-rose-500/15 text-rose-400'
                          : 'bg-indigo-500/15 text-indigo-400'
                      }`}
                    >
                      {blacklisted ? (
                        <Ban className="h-3.5 w-3.5" />
                      ) : isNovel ? (
                        <BookText className="h-4 w-4" />
                      ) : (
                        <Image className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="max-w-full truncate font-medium">{item.title}</span>
                        <span className="shrink-0 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-400">
                          {item.reason}
                        </span>
                        {item.alreadyInShelf && (
                          <span className="shrink-0 inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-500">
                            <Check className="h-2.5 w-2.5" />
                            已在书架
                          </span>
                        )}
                        {blacklisted && (
                          <span className="shrink-0 inline-flex items-center gap-0.5 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-400">
                            <Ban className="h-2.5 w-2.5" />
                            已拉黑
                          </span>
                        )}
                      </div>
                      <div
                        style={{ color: 'var(--sf-text-muted)' }}
                        className="truncate font-mono text-[10px]"
                        title={item.path}
                      >
                        {item.path}
                      </div>
                    </div>
                  </label>

                  {blacklisted ? (
                    <button
                      type="button"
                      onClick={() => removeFromBlacklist(item.path)}
                      title="移出扫描黑名单"
                      style={{
                        backgroundColor: 'var(--sf-input)',
                        borderColor: 'var(--sf-border)',
                      }}
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium text-indigo-400 hover:border-indigo-500"
                    >
                      <RotateCcw className="h-3 w-3" />
                      恢复
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addToBlacklist([item.path], item.title)}
                      title="拉黑此项，以后扫描不再显示"
                      style={{
                        backgroundColor: 'var(--sf-input)',
                        borderColor: 'var(--sf-border)',
                      }}
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium opacity-75 transition hover:border-rose-500/60 hover:text-rose-400 hover:opacity-100"
                    >
                      <Ban className="h-3 w-3" />
                      拉黑
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {renderUndoBanner()}

          <div
            style={{ borderColor: 'var(--sf-border)' }}
            className="flex items-center justify-between border-t px-4 py-3 text-xs"
          >
            <span style={{ color: 'var(--sf-text-muted)' }}>已勾选 {selected.size} 本</span>
            <button
              disabled={importing || selected.size === 0}
              onClick={handleImport}
              className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-6 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
            >
              {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              加入书架 ({selected.size})
            </button>
          </div>
        </>
      )}
    </div>
  );
};
