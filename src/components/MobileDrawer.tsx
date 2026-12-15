import React from 'react';
import {
  BookOpen,
  BookText,
  Clock,
  Library,
  Palette,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import type { AppSettings, BookKind, ThemeId } from '../shared/types';
import { THEME_PRESETS } from '../themes/themes';

interface MobileDrawerProps {
  open: boolean;
  mode: BookKind;
  filter: string;
  comicCount: number;
  novelCount: number;
  settings: AppSettings;
  onClose: () => void;
  onSelectFilter: (filter: 'all' | 'recent') => void;
  onSelectTheme: (theme: ThemeId) => void;
  onOpenImport: () => void;
  onOpenSettings: () => void;
}

export const MobileDrawer: React.FC<MobileDrawerProps> = ({
  open,
  mode,
  filter,
  comicCount,
  novelCount,
  settings,
  onClose,
  onSelectFilter,
  onSelectTheme,
  onOpenImport,
  onOpenSettings,
}) => {
  if (!open) return null;
  const isNovel = mode === 'novel';

  return (
    <div
      className="fixed inset-0 z-50 flex md:hidden bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: 'var(--sf-modal)',
          borderColor: 'var(--sf-border)',
          color: 'var(--sf-text)',
          paddingTop: 'max(1rem, env(safe-area-inset-top))',
          paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
        }}
        className="flex h-full w-[78vw] max-w-[300px] flex-col border-r shadow-2xl"
      >
        {/* Top Avatar / Profile Header */}
        <div
          style={{ borderColor: 'var(--sf-border)' }}
          className="flex items-center justify-between border-b px-4 pb-4"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-base font-bold text-white shadow-md ring-2 ring-indigo-400/30">
              SF
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight">StripFlow</div>
              <div style={{ color: 'var(--sf-text-muted)' }} className="mt-0.5 text-[11px]">
                漫画 {comicCount} 本 · 小说 {novelCount} 本
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 opacity-65 active:bg-white/10"
            aria-label="关闭侧边栏"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Drawer Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-3.5 py-4">
          {/* Bookshelf Filters */}
          <div className="space-y-1">
            <div
              style={{ color: 'var(--sf-text-muted)' }}
              className="px-2 pb-1 text-[11px] font-medium"
            >
              书架视图
            </div>
            <button
              type="button"
              onClick={() => {
                onSelectFilter('all');
                onClose();
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium transition ${
                filter === 'all' ? 'bg-indigo-600/15 text-indigo-500' : 'opacity-85 active:bg-white/5'
              }`}
            >
              {isNovel ? <BookText className="h-4 w-4" /> : <Library className="h-4 w-4" />}
              {isNovel ? `全部小说 (${novelCount})` : `全部漫画 (${comicCount})`}
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectFilter('recent');
                onClose();
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium transition ${
                filter === 'recent' ? 'bg-indigo-600/15 text-indigo-500' : 'opacity-85 active:bg-white/5'
              }`}
            >
              <Clock className="h-4 w-4" />
              最近阅读
            </button>
          </div>

          {/* Quick Theme Switcher */}
          <div>
            <div
              style={{ color: 'var(--sf-text-muted)' }}
              className="flex items-center gap-1.5 px-2 pb-2 text-[11px] font-medium"
            >
              <Palette className="h-3.5 w-3.5 text-indigo-500" />
              快捷更换主题
            </div>
            <div className="grid grid-cols-2 gap-2">
              {THEME_PRESETS.filter((t) => t.id !== 'custom').map((t) => {
                const active = settings.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTheme(t.id)}
                    style={{
                      backgroundColor: 'var(--sf-input)',
                      borderColor: active ? '#6366f1' : 'var(--sf-border)',
                    }}
                    className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                      active ? 'ring-1 ring-indigo-500/50 font-semibold' : 'opacity-85'
                    }`}
                  >
                    <span
                      style={{ background: t.swatch }}
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/20"
                    />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Actions */}
          <div className="space-y-1.5">
            <div
              style={{ color: 'var(--sf-text-muted)' }}
              className="px-2 pb-1 text-[11px] font-medium"
            >
              常用操作
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenImport();
              }}
              style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
              className="flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-medium active:opacity-80"
            >
              <Plus className="h-4 w-4 text-indigo-500" />
              {isNovel ? '扫描 / 导入本地小说' : '扫描 / 导入本地漫画'}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
              className="flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-medium active:opacity-80"
            >
              <Settings className="h-4 w-4 text-indigo-500" />
              更多设置
            </button>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{ borderColor: 'var(--sf-border)', color: 'var(--sf-text-muted)' }}
          className="flex items-center justify-between border-t px-4 pt-3 text-[11px]"
        >
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5 text-indigo-500" />
            StripFlow Android
          </span>
          <span>长按封面可改名或移除</span>
        </div>
      </aside>
    </div>
  );
};
