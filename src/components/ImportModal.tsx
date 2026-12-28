import React, { useState } from 'react';
import { BookText, FileArchive, FolderOpen, FolderPlus, X } from 'lucide-react';
import type { AppSettings, BookKind } from '../shared/types';
import { AutoScanPanel } from './AutoScanPanel';
import { isAndroidNative } from '../platform/androidBridge';

interface ImportModalProps {
  mode: BookKind;
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onImportScanned: (paths: string[]) => Promise<void>;
  onPickFolder: () => Promise<void>;
  onPickArchive: () => Promise<void>;
  onPickNovel: () => Promise<void>;
  onAddLibrary: () => Promise<void>;
  onClose: () => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  mode,
  settings,
  onUpdateSettings,
  onImportScanned,
  onPickFolder,
  onPickArchive,
  onPickNovel,
  onAddLibrary,
  onClose,
}) => {
  const isNovel = mode === 'novel';
  const [tab, setTab] = useState<'scan' | 'manual'>('scan');
  const [busy, setBusy] = useState(false);

  const runManualAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={() => !busy && onClose()}
    >
      <div
        style={{
          backgroundColor: 'var(--sf-modal)',
          borderColor: 'var(--sf-border)',
          color: 'var(--sf-text)',
        }}
        className="flex h-[84vh] sm:h-[76vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{ borderColor: 'var(--sf-border)' }}
          className="relative flex items-center justify-center border-b px-5 py-3.5"
        >
          <h2 className="text-base font-semibold">
            {isNovel ? '导入本地小说' : '导入本地漫画'}
          </h2>
          <button
            disabled={busy}
            onClick={onClose}
            className="absolute right-4 rounded-lg p-1.5 opacity-70 hover:opacity-100 disabled:opacity-30"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Dual Tabs: 智能扫描 | 手动添加 */}
        <div
          style={{ borderColor: 'var(--sf-border)' }}
          className="grid grid-cols-2 border-b text-sm"
        >
          {(
            [
              ['scan', '智能扫描'],
              ['manual', '手动添加'],
            ] as const
          ).map(([key, label]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                disabled={busy}
                onClick={() => setTab(key)}
                className={`relative py-3 font-medium transition ${
                  active ? 'text-indigo-500' : 'opacity-60 hover:opacity-100'
                }`}
              >
                {label}
                {active && (
                  <span className="absolute bottom-0 left-1/2 h-0.5 w-10 -translate-x-1/2 rounded-full bg-indigo-500" />
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        {tab === 'scan' ? (
          <AutoScanPanel
            mode={mode}
            settings={settings}
            onUpdateSettings={onUpdateSettings}
            onBusyChange={setBusy}
            onImportSelected={async (paths) => {
              await onImportScanned(paths);
              onClose();
            }}
          />
        ) : (
          <div className="flex flex-1 flex-col justify-center gap-3 px-8 py-6">
            {isNovel ? (
              <>
                <button
                  disabled={busy}
                  onClick={() => runManualAction(onPickNovel)}
                  style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
                  className="flex items-center gap-4 rounded-2xl border p-4 text-left transition hover:border-indigo-500 disabled:opacity-50"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
                    <BookText className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">选择本地小说文件</div>
                    <div style={{ color: 'var(--sf-text-muted)' }} className="mt-0.5 text-xs">
                      支持 TXT（自动识别 UTF-8 / GBK 与分章）及 EPUB（含封面与插图）
                    </div>
                  </div>
                </button>

                {!isAndroidNative() && (
                  <button
                    disabled={busy}
                    onClick={() => runManualAction(onAddLibrary)}
                    style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
                    className="flex items-center gap-4 rounded-2xl border p-4 text-left transition hover:border-indigo-500 disabled:opacity-50"
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
                      <FolderPlus className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold">添加整个小说库目录</div>
                      <div style={{ color: 'var(--sf-text-muted)' }} className="mt-0.5 text-xs">
                        绑定一个本地文件夹，自动持续管理该目录下的全部小说
                      </div>
                    </div>
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  disabled={busy}
                  onClick={() => runManualAction(onPickFolder)}
                  style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
                  className="flex items-center gap-4 rounded-2xl border p-4 text-left transition hover:border-indigo-500 disabled:opacity-50"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
                    <FolderOpen className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">选择单本漫画文件夹</div>
                    <div style={{ color: 'var(--sf-text-muted)' }} className="mt-0.5 text-xs">
                      支持单话散图目录与多话子目录（自动自然排序）
                    </div>
                  </div>
                </button>

                <button
                  disabled={busy}
                  onClick={() => runManualAction(onPickArchive)}
                  style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
                  className="flex items-center gap-4 rounded-2xl border p-4 text-left transition hover:border-indigo-500 disabled:opacity-50"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
                    <FileArchive className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">选择漫画压缩包</div>
                    <div style={{ color: 'var(--sf-text-muted)' }} className="mt-0.5 text-xs">
                      {isAndroidNative()
                        ? '支持 ZIP / CBZ 免解压直读（支持多选）'
                        : '支持 ZIP / CBZ / RAR / CBR / 7Z 免解压直读（支持多选）'}
                    </div>
                  </div>
                </button>

                {!isAndroidNative() && (
                  <button
                    disabled={busy}
                    onClick={() => runManualAction(onAddLibrary)}
                    style={{ backgroundColor: 'var(--sf-input)', borderColor: 'var(--sf-border)' }}
                    className="flex items-center gap-4 rounded-2xl border p-4 text-left transition hover:border-indigo-500 disabled:opacity-50"
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
                      <FolderPlus className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold">添加整个漫画库目录</div>
                      <div style={{ color: 'var(--sf-text-muted)' }} className="mt-0.5 text-xs">
                        绑定一个总目录（例如 D:\漫画），一键扫描并持续管理旗下全部作品
                      </div>
                    </div>
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
