import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, FolderPlus, ImagePlus, RotateCcw, ShieldBan, Trash2, X } from 'lucide-react';
import type { AppSettings, ContextMenuStatus, ThemeId, WidthMode } from '../shared/types';
import { getPathBaseName, normalizeScanPath } from '../shared/scanFilter';
import { THEME_PRESETS } from '../themes/themes';
import { isAndroidNative } from '../platform/androidBridge';

interface SettingsModalProps {
  settings: AppSettings;
  onUpdate: (partial: Partial<AppSettings>) => Promise<void>;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdate,
  onClose,
}) => {
  const [ctxStatus, setCtxStatus] = useState<ContextMenuStatus>({
    supported: false,
    registered: false,
  });
  const [busyCtx, setBusyCtx] = useState(false);
  const [cleared, setCleared] = useState(false);
  const [blacklistExpanded, setBlacklistExpanded] = useState(false);

  const scanBlacklist = settings.scanBlacklist ?? [];

  const handleRemoveBlacklistEntry = async (targetPath: string) => {
    const key = normalizeScanPath(targetPath);
    const next = scanBlacklist.filter((p) => normalizeScanPath(p) !== key);
    await onUpdate({ scanBlacklist: next });
  };

  const handleClearBlacklist = async () => {
    await onUpdate({ scanBlacklist: [] });
    setBlacklistExpanded(false);
  };

  useEffect(() => {
    window.stripflow.getContextMenuStatus().then(setCtxStatus).catch(() => {});
  }, []);

  const toggleCtxMenu = async () => {
    setBusyCtx(true);
    try {
      const next = await window.stripflow.setContextMenuRegistered(!ctxStatus.registered);
      setCtxStatus(next);
    } finally {
      setBusyCtx(false);
    }
  };

  const handleSelectTheme = async (theme: ThemeId) => {
    if (theme === 'custom' && !settings.customBgUrl) {
      const url = await window.stripflow.pickBackgroundImage();
      if (url) {
        await onUpdate({ theme: 'custom', customBgUrl: url });
      }
      return;
    }
    await onUpdate({ theme });
  };

  const handlePickCustomBg = async () => {
    const url = await window.stripflow.pickBackgroundImage();
    if (url) {
      await onUpdate({ theme: 'custom', customBgUrl: url });
    }
  };

  const handleClearCache = async () => {
    await window.stripflow.clearCache();
    setCleared(true);
    setTimeout(() => setCleared(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: 'var(--sf-modal)',
          borderColor: 'var(--sf-border)',
          color: 'var(--sf-text)',
        }}
        className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{ borderColor: 'var(--sf-border)' }}
          className="flex items-center justify-between border-b px-5 py-4"
        >
          <h2 className="text-base font-semibold">偏好设置 & 外观主题</h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-5 px-5 py-5 text-sm">
          {/* Theme Picker */}
          <div>
            <label style={{ color: 'var(--sf-text-sub)' }} className="mb-2 block text-xs font-medium">
              界面与阅读背景主题
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {THEME_PRESETS.filter((p) => !isAndroidNative() || p.id !== 'custom').map((preset) => {
                const active = settings.theme === preset.id;
                return (
                  <button
                    key={preset.id}
                    onClick={() => handleSelectTheme(preset.id)}
                    style={{
                      backgroundColor: 'var(--sf-input)',
                      borderColor: active ? '#6366f1' : 'var(--sf-border)',
                    }}
                    className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                      active ? 'ring-1 ring-indigo-500' : 'hover:opacity-90'
                    }`}
                  >
                    <span
                      className="h-7 w-7 shrink-0 rounded-lg border border-black/15 shadow-inner"
                      style={{ background: preset.swatch }}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium">{preset.label}</div>
                      <div
                        style={{ color: 'var(--sf-text-muted)' }}
                        className="truncate text-[10px]"
                      >
                        {preset.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {!isAndroidNative() && settings.theme === 'custom' && (
              <div
                style={{
                  backgroundColor: 'var(--sf-input)',
                  borderColor: 'var(--sf-border)',
                }}
                className="mt-3 space-y-3 rounded-xl border p-3.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="text-xs font-medium">自定义背景图片</div>
                  <button
                    onClick={handlePickCustomBg}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    {settings.customBgUrl ? '更换背景图' : '导入背景图'}
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span style={{ color: 'var(--sf-text-sub)' }}>背景暗化遮罩（提升文字清晰度）</span>
                    <span className="font-mono">{Math.round(settings.customBgOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.85}
                    step={0.05}
                    value={settings.customBgOpacity}
                    onChange={(e) => onUpdate({ customBgOpacity: Number(e.target.value) })}
                    className="w-full accent-indigo-500"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span style={{ color: 'var(--sf-text-sub)' }}>背景高斯模糊</span>
                    <span className="font-mono">{settings.customBgBlur} px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    step={1}
                    value={settings.customBgBlur}
                    onChange={(e) => onUpdate({ customBgBlur: Number(e.target.value) })}
                    className="w-full accent-indigo-500"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Width Mode */}
          <div>
            <label style={{ color: 'var(--sf-text-sub)' }} className="mb-2 block text-xs font-medium">
              默认宽度模式
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['unified', '统一宽度'],
                  ['original', '按每话原宽'],
                  ['fit', '适应窗口'],
                ] as [WidthMode, string][]
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  onClick={() => onUpdate({ defaultWidthMode: mode })}
                  style={{
                    backgroundColor:
                      settings.defaultWidthMode === mode ? 'rgba(99, 102, 241, 0.16)' : 'var(--sf-input)',
                    borderColor:
                      settings.defaultWidthMode === mode ? '#6366f1' : 'var(--sf-border)',
                  }}
                  className="rounded-lg border px-3 py-2 text-xs font-medium transition"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span style={{ color: 'var(--sf-text-sub)' }}>统一基准宽度</span>
                <span className="font-mono">{settings.unifiedWidthPx} px</span>
              </div>
              <input
                type="range"
                min={420}
                max={1400}
                step={20}
                value={settings.unifiedWidthPx}
                onChange={(e) => onUpdate({ unifiedWidthPx: Number(e.target.value) })}
                className="w-full accent-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span style={{ color: 'var(--sf-text-sub)' }}>图片间距（条漫推荐 0）</span>
                <span className="font-mono">{settings.imageGapPx} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                step={1}
                value={settings.imageGapPx}
                onChange={(e) => onUpdate({ imageGapPx: Number(e.target.value) })}
                className="w-full accent-indigo-500"
              />
            </div>
          </div>

          <div
            style={{ borderColor: 'var(--sf-border)' }}
            className="border-t pt-4 space-y-3"
          >
            {ctxStatus.supported && (
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium">Windows 资源管理器右键菜单</div>
                  <div style={{ color: 'var(--sf-text-muted)' }} className="text-[11px]">
                    右键漫画文件夹「使用 StripFlow 阅读」（无需管理员权限）
                  </div>
                </div>
                <button
                  disabled={busyCtx}
                  onClick={toggleCtxMenu}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    ctxStatus.registered
                      ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/40'
                      : 'bg-indigo-600 text-white hover:bg-indigo-500'
                  }`}
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  {ctxStatus.registered ? '已启用' : '启用'}
                </button>
              </div>
            )}

            {/* Scan Filter & Blacklist Management */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium">扫描时隐藏已在书架的内容</div>
                  <div style={{ color: 'var(--sf-text-muted)' }} className="text-[11px]">
                    智能扫描漫画/小说时默认不显示已导入的项目
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdate({ scanHideInShelf: !settings.scanHideInShelf })}
                  style={{
                    backgroundColor: settings.scanHideInShelf
                      ? 'rgba(99, 102, 241, 0.18)'
                      : 'var(--sf-input)',
                    borderColor: settings.scanHideInShelf ? '#6366f1' : 'var(--sf-border)',
                  }}
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    settings.scanHideInShelf ? 'text-indigo-400' : 'opacity-80 hover:opacity-100'
                  }`}
                >
                  {settings.scanHideInShelf ? '已开启' : '已关闭'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium">
                    扫描黑名单（{scanBlacklist.length} 项）
                  </div>
                  <div style={{ color: 'var(--sf-text-muted)' }} className="text-[11px]">
                    被拉黑的非漫画/非小说文件在扫描时将被自动隐藏
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {scanBlacklist.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setBlacklistExpanded((v) => !v)}
                      style={{
                        backgroundColor: 'var(--sf-input)',
                        borderColor: 'var(--sf-border)',
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:border-indigo-500"
                    >
                      <ShieldBan className="h-3.5 w-3.5 text-rose-400" />
                      管理
                      {blacklistExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              {blacklistExpanded && scanBlacklist.length > 0 && (
                <div
                  style={{
                    backgroundColor: 'var(--sf-input)',
                    borderColor: 'var(--sf-border)',
                  }}
                  className="rounded-xl border p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between px-1 text-[11px]">
                    <span style={{ color: 'var(--sf-text-sub)' }}>
                      已拉黑的路径
                    </span>
                    <button
                      type="button"
                      onClick={handleClearBlacklist}
                      className="text-rose-400 hover:underline"
                    >
                      清空全部
                    </button>
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-zinc-800/30">
                    {scanBlacklist.map((p) => (
                      <div
                        key={p}
                        className="flex items-center justify-between gap-2 py-1.5 px-1 text-xs"
                      >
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
                          onClick={() => handleRemoveBlacklistEntry(p)}
                          className="shrink-0 inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-indigo-400 hover:bg-indigo-500/15"
                        >
                          <RotateCcw className="h-3 w-3" />
                          移出
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium">清理压缩包临时缓存</div>
                <div style={{ color: 'var(--sf-text-muted)' }} className="text-[11px]">
                  清除 7Z/压缩包读取产生的临时解压文件
                </div>
              </div>
              <button
                onClick={handleClearCache}
                style={{
                  backgroundColor: 'var(--sf-input)',
                  borderColor: 'var(--sf-border)',
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium hover:opacity-80"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {cleared ? '已清理' : '清理缓存'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
