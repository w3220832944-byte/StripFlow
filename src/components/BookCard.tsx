import React, { useRef, useState } from 'react';
import { Check, FolderOpen, Pin, Trash2 } from 'lucide-react';
import type { BookSummary, ReadingProgress } from '../shared/types';
import { isAndroidNative } from '../platform/androidBridge';

interface BookCardProps {
  book: BookSummary;
  progress?: ReadingProgress;
  selectMode?: boolean;
  selectedOrder?: number;
  onOpen: (bookId: string) => void;
  onReveal: (path: string) => void;
  onRemove: (bookId: string) => void;
  onLongPress?: (book: BookSummary) => void;
}

const SOURCE_BADGE: Record<BookSummary['sourceType'], string> = {
  folder: 'DIR',
  zip: 'ZIP',
  rar: 'RAR',
  '7z': '7Z',
  txt: 'TXT',
  epub: 'EPUB',
  merged: '合集',
};

export const BookCard: React.FC<BookCardProps> = ({
  book,
  progress,
  selectMode = false,
  selectedOrder = 0,
  onOpen,
  onReveal,
  onRemove,
  onLongPress,
}) => {
  const [isTallStrip, setIsTallStrip] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const isAndroid = isAndroidNative();

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!onLongPress) return;
    const t = e.touches[0];
    touchStartPosRef.current = { x: t.clientX, y: t.clientY };
    longPressedRef.current = false;
    clearLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressedRef.current = true;
      window.getSelection?.()?.removeAllRanges();
      if (navigator.vibrate) navigator.vibrate(25);
      onLongPress(book);
    }, 450);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartPosRef.current) return;
    const t = e.touches[0];
    const dx = t.clientX - touchStartPosRef.current.x;
    const dy = t.clientY - touchStartPosRef.current.y;
    if (Math.hypot(dx, dy) > 10) {
      clearLongPress();
    }
  };

  const handleTouchEnd = () => {
    clearLongPress();
  };

  const isNovel = book.kind === 'novel';
  const unit = isNovel ? '章' : '话';
  const readChapter = progress ? progress.chapterIndex + 1 : 0;
  const pct =
    book.chapterCount > 0 && progress
      ? Math.min(100, Math.round((readChapter / book.chapterCount) * 100))
      : 0;

  return (
    <div
      draggable={false}
      onDragStart={(e) => e.preventDefault()}
      onContextMenu={(e) => {
        if (onLongPress) {
          e.preventDefault();
          onLongPress(book);
        }
      }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onClick={() => {
        if (longPressedRef.current) {
          longPressedRef.current = false;
          return;
        }
        onOpen(book.id);
      }}
      style={{
        backgroundColor: 'var(--sf-card)',
        borderColor: selectedOrder > 0 ? '#6366f1' : 'var(--sf-border)',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
      }}
      className={`group relative flex select-none flex-col overflow-hidden rounded-xl border backdrop-blur-md cursor-pointer transition hover:border-indigo-500/60 hover:shadow-lg active:scale-[0.98] ${
        selectedOrder > 0 ? 'ring-2 ring-indigo-500' : ''
      }`}
    >
      <div
        style={{ backgroundColor: 'var(--sf-card)' }}
        className="relative aspect-[5/7] w-full overflow-hidden"
      >
        {book.coverUrl ? (
          <>
            {!isTallStrip && (
              <img
                src={book.coverUrl}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full scale-115 object-cover opacity-75 blur-lg"
              />
            )}
            <img
              src={book.coverUrl}
              alt={book.title}
              draggable={false}
              loading="lazy"
              decoding="async"
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth > 0) {
                  setIsTallStrip(img.naturalHeight / img.naturalWidth > 2.2);
                }
              }}
              className={`relative z-10 h-full w-full transition duration-300 group-hover:scale-[1.03] ${
                isTallStrip ? 'object-cover object-top' : 'object-contain'
              }`}
            />
          </>
        ) : isNovel ? (
          <div className="relative flex h-full w-full flex-col justify-between bg-gradient-to-br from-slate-800 via-indigo-950 to-slate-900 p-4 text-left">
            <div className="absolute inset-y-0 left-0 w-2 bg-indigo-500/40" />
            <div className="mt-6 pl-2 text-sm font-semibold leading-snug text-zinc-100 line-clamp-4">
              {book.title}
            </div>
            <div className="pl-2 text-[11px] text-indigo-300/80 truncate">
              {book.author || (book.sourceType === 'txt' ? 'TXT 电子书' : 'EPUB 电子书')}
            </div>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-zinc-600">
            无封面
          </div>
        )}

        <div className="absolute left-2 top-2 z-20 flex items-center gap-1">
          <span className="rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-300 backdrop-blur-sm">
            {SOURCE_BADGE[book.sourceType]}
          </span>
          {book.pinnedAt && (
            <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/90 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-950 shadow-sm backdrop-blur-sm">
              <Pin className="h-2.5 w-2.5 fill-current" />
              置顶
            </span>
          )}
        </div>

        {selectMode && (
          <div className="absolute right-2 top-2 z-30">
            {selectedOrder > 0 ? (
              <div className="flex h-6 min-w-6 items-center justify-center rounded-full bg-indigo-600 px-1.5 text-[11px] font-bold text-white shadow-md">
                {selectedOrder}
              </div>
            ) : (
              <div className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white/80 bg-black/45 shadow-sm">
                <Check className="h-3 w-3 text-transparent" />
              </div>
            )}
          </div>
        )}

        {!isAndroid && !selectMode && (
          <div
            className="absolute right-2 top-2 z-20 flex gap-1 opacity-0 transition group-hover:opacity-100"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              title="在资源管理器中显示"
              onClick={() => onReveal(book.sourcePath)}
              className="rounded-md bg-black/75 p-1.5 text-zinc-200 backdrop-blur-sm hover:bg-indigo-600"
            >
              <FolderOpen className="h-3.5 w-3.5" />
            </button>
            <button
              title="从书架移除（不删除本地文件）"
              onClick={() => onRemove(book.id)}
              className="rounded-md bg-black/75 p-1.5 text-zinc-200 backdrop-blur-sm hover:bg-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {pct > 0 && (
          <div className="absolute bottom-0 left-0 right-0 z-20 h-1 bg-black/60">
            <div className="h-full bg-indigo-500" style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between gap-1 p-2.5">
        <h3
          style={{ color: 'var(--sf-text)' }}
          className="line-clamp-2 text-xs font-medium leading-snug"
          title={book.title}
        >
          {book.title}
        </h3>
        <div
          style={{ color: 'var(--sf-text-muted)' }}
          className="flex items-center justify-between text-[11px]"
        >
          <span>
            {book.chapterCount} {unit}
          </span>
          {progress ? (
            <span className="text-indigo-500 font-medium">
              读至第 {readChapter} {unit}
            </span>
          ) : (
            <span>未读</span>
          )}
        </div>
      </div>
    </div>
  );
};
