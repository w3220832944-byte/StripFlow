import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Eye,
  Layers,
  Loader2,
  X,
} from 'lucide-react';
import type { BookSummary } from '../shared/types';

interface MergeComicsModalProps {
  initialBooks: BookSummary[];
  onConfirm: (orderedIds: string[], title: string) => Promise<void>;
  onClose: () => void;
}

export const MergeComicsModal: React.FC<MergeComicsModalProps> = ({
  initialBooks,
  onConfirm,
  onClose,
}) => {
  const [ordered, setOrdered] = useState<BookSummary[]>(initialBooks);
  const [title, setTitle] = useState<string>(initialBooks[0]?.title ?? '合并漫画');
  const [submitting, setSubmitting] = useState(false);

  const [previewBook, setPreviewBook] = useState<BookSummary | null>(null);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);

  const move = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= ordered.length) return;
    setOrdered((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const sortByName = () => {
    setOrdered((prev) =>
      [...prev].sort((a, b) => a.title.localeCompare(b.title, 'zh-CN', { numeric: true }))
    );
  };

  const openPreview = async (book: BookSummary) => {
    setPreviewBook(book);
    setPreviewUrls([]);
    setPreviewLoading(true);
    try {
      const urls = await window.stripflow.previewBookPages(book.id, 6);
      setPreviewUrls(urls);
    } catch {
      setPreviewUrls(book.coverUrl ? [book.coverUrl] : []);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (ordered.length < 2 || submitting) return;
    setSubmitting(true);
    try {
      await onConfirm(
        ordered.map((b) => b.id),
        title.trim() || ordered[0].title
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={() => !submitting && !previewBook && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: 'var(--sf-modal)',
          borderColor: 'var(--sf-border)',
          color: 'var(--sf-text)',
          paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        }}
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border-t shadow-2xl sm:rounded-2xl sm:border"
      >
        {/* Header */}
        <div
          style={{ borderColor: 'var(--sf-border)' }}
          className="flex items-center justify-between border-b px-4 py-3.5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Layers className="h-4 w-4 text-indigo-500" />
            合并为一本漫画（{ordered.length} 项）
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Merged Title Input */}
        <div
          style={{ borderColor: 'var(--sf-border)' }}
          className="space-y-2 border-b px-4 py-3"
        >
          <div className="flex items-center justify-between">
            <label style={{ color: 'var(--sf-text-sub)' }} className="text-xs font-medium">
              合并后的漫画名称
            </label>
            <button
              type="button"
              onClick={sortByName}
              style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium active:opacity-75"
            >
              <ArrowUpDown className="h-3 w-3 text-indigo-500" />
              按名称排序
            </button>
          </div>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="输入合并后的书名..."
            style={{
              backgroundColor: 'var(--sf-input)',
              borderColor: 'var(--sf-border)',
              color: 'var(--sf-text)',
            }}
            className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
          <p style={{ color: 'var(--sf-text-muted)' }} className="text-[11px]">
            点击任意章节可预览前几页确认顺序，合并不会修改本地原文件
          </p>
        </div>

        {/* Ordered Chapters List */}
        <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
          {ordered.map((book, idx) => (
            <div
              key={book.id}
              style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
              className="flex items-center gap-2.5 rounded-xl border p-2"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600/20 text-[11px] font-bold text-indigo-400">
                {idx + 1}
              </span>

              <button
                type="button"
                onClick={() => openPreview(book)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left active:opacity-75"
              >
                <div className="h-12 w-9 shrink-0 overflow-hidden rounded-md bg-black/30">
                  {book.coverUrl ? (
                    <img
                      src={book.coverUrl}
                      alt={book.title}
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium">{book.title}</div>
                  <div style={{ color: 'var(--sf-text-muted)' }} className="mt-0.5 flex items-center gap-1.5 text-[11px]">
                    <span>{book.chapterCount} 话</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-0.5 text-indigo-400">
                      <Eye className="h-3 w-3" />
                      点击预览
                    </span>
                  </div>
                </div>
              </button>

              <div className="flex shrink-0 flex-col gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => move(idx, -1)}
                  style={{ borderColor: 'var(--sf-border)' }}
                  className="rounded-md border p-1 active:bg-white/10 disabled:opacity-25"
                  aria-label="上移"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === ordered.length - 1}
                  onClick={() => move(idx, 1)}
                  style={{ borderColor: 'var(--sf-border)' }}
                  className="rounded-md border p-1 active:bg-white/10 disabled:opacity-25"
                  aria-label="下移"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Footer Confirm */}
        <div
          style={{ borderColor: 'var(--sf-border)' }}
          className="flex items-center gap-2 border-t px-4 pt-3"
        >
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
            className="flex-1 rounded-xl border py-2.5 text-sm font-medium active:opacity-80"
          >
            取消
          </button>
          <button
            type="button"
            disabled={submitting || ordered.length < 2}
            onClick={handleConfirm}
            className="flex-[1.5] rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white shadow-sm active:bg-indigo-700 disabled:opacity-40"
          >
            {submitting ? '合并中...' : `确认合并 (${ordered.length} 项)`}
          </button>
        </div>
      </div>

      {/* Quick Chapter Preview Overlay */}
      {previewBook && (
        <div
          className="fixed inset-0 z-[60] flex flex-col bg-black/95"
          style={{
            paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
            paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
          }}
          onClick={() => setPreviewBook(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-between border-b border-white/10 px-4 pb-3 text-zinc-100"
          >
            <div className="min-w-0 flex-1 pr-3">
              <div className="truncate text-sm font-semibold">{previewBook.title}</div>
              <div className="text-[11px] text-zinc-400">快速预览前 {previewUrls.length || 6} 页（点击关闭）</div>
            </div>
            <button
              type="button"
              onClick={() => setPreviewBook(null)}
              className="rounded-full bg-white/10 p-2 text-zinc-200 active:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-3">
            {previewLoading ? (
              <div className="flex h-full items-center justify-center text-zinc-400">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            ) : (
              <div className="mx-auto flex max-w-xl flex-col gap-1">
                {previewUrls.map((url, i) => (
                  <img
                    key={i}
                    src={url}
                    alt={`第 ${i + 1} 页`}
                    className="w-full rounded bg-zinc-900"
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
