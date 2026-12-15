import React, { useEffect, useMemo, useState } from 'react';
import {
  BookText,
  Check,
  FolderSearch,
  HardDrive,
  Image,
  Loader2,
  Square,
  Zap,
} from 'lucide-react';
import type {
  AutoScanProgress,
  BookKind,
  DiscoveredItem,
  ScanQuickTargets,
} from '../shared/types';
import { isAndroidNative } from '../platform/androidBridge';

interface AutoScanPanelProps {
  mode: BookKind;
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

  useEffect(() => {
    window.stripflow.getScanQuickTargets().then(setQuickTargets).catch(() => {});
    return window.stripflow.onAutoScanProgress(setProgress);
  }, []);

  useEffect(() => {
    onBusyChange?.(scanning || importing);
  }, [scanning, importing, onBusyChange]);

  const startScan = async (dirs: string[], maxDepth = 6) => {
    if (dirs.length === 0) return;
    setScanning(true);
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
      setSelected(new Set(sorted.filter(isRecommendedForAutoCheck).map((i) => i.path)));
    } finally {
      setScanning(false);
    }
  };

  const pickCustomAndScan = async () => {
    const dir = await window.stripflow.pickScanDirectory();
    if (dir) await startScan([dir], 6);
  };

  const unimportedCount = useMemo(
    () => (items ?? []).filter((i) => !i.alreadyInShelf).length,
    [items]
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
      check ? new Set(items.filter((i) => !i.alreadyInShelf).map((i) => i.path)) : new Set()
    );
  };

  const handleImport = async () => {
    const paths = Array.from(selected);
    if (paths.length === 0) return;
    setImporting(true);
    try {
      await onImportSelected(paths);
    } finally {
      setImporting(false);
    }
  };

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

  if (items === null) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-8 text-center">
        <div
          style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
          className="max-w-md rounded-2xl border px-6 py-5 text-xs leading-relaxed"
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
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div
        style={{ borderColor: 'var(--sf-border)' }}
        className="flex items-center justify-between border-b px-5 py-2.5 text-xs"
      >
        <span>
          共发现 <strong>{items.length}</strong> 本{isNovel ? '小说' : '漫画'}
          {unimportedCount < items.length && (
            <span style={{ color: 'var(--sf-text-muted)' }}>
              （其中 {items.length - unimportedCount} 本已在书架）
            </span>
          )}
        </span>
        <div className="flex items-center gap-3 text-[11px]">
          <button onClick={() => setItems(null)} className="opacity-70 hover:underline">
            重新扫描
          </button>
          {unimportedCount > 0 && (
            <>
              <button onClick={() => selectAll(true)} className="text-indigo-400 hover:underline">
                全选
              </button>
              <button onClick={() => selectAll(false)} className="opacity-70 hover:underline">
                取消全选
              </button>
            </>
          )}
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
      ) : (
        <>
          <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/30 px-3 py-1">
            {items.map((item) => (
              <label
                key={item.path}
                className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2.5 text-xs transition hover:bg-indigo-500/10 ${
                  item.alreadyInShelf ? 'opacity-50' : ''
                }`}
              >
                <input
                  type="checkbox"
                  disabled={item.alreadyInShelf}
                  checked={selected.has(item.path)}
                  onChange={() => toggleItem(item.path)}
                  className="accent-indigo-500"
                />
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-indigo-500/15 text-indigo-400">
                  {isNovel ? <BookText className="h-4 w-4" /> : <Image className="h-4 w-4" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{item.title}</span>
                    <span className="shrink-0 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-400">
                      {item.reason}
                    </span>
                    {item.alreadyInShelf && (
                      <span className="shrink-0 inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-500">
                        <Check className="h-2.5 w-2.5" />
                        已在书架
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
            ))}
          </div>

          <div
            style={{ borderColor: 'var(--sf-border)' }}
            className="flex items-center justify-between border-t px-5 py-3 text-xs"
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
