import React from 'react';
import { Eye, Play, Pause, Sun } from 'lucide-react';
import type {
  AppSettings,
  NovelFontFamily,
  NovelPageAnim,
} from '../shared/types';
import { NOVEL_PAPER_PRESETS, type NovelPaperPreset } from '../themes/novelPapers';

interface NovelSettingsSheetProps {
  open: boolean;
  settings: AppSettings;
  paper: NovelPaperPreset;
  pageAnim: NovelPageAnim;
  autoScrolling: boolean;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onSelectPageAnim: (anim: NovelPageAnim) => void;
  onToggleAutoScroll: () => void;
  onClose: () => void;
}

const FONT_OPTIONS: { id: NovelFontFamily; label: string; family: string }[] = [
  { id: 'sans', label: '黑体', family: 'system-ui, -apple-system, "PingFang SC", sans-serif' },
  { id: 'serif', label: '宋体', family: '"Songti SC", "SimSun", Georgia, serif' },
  { id: 'kai', label: '楷体', family: '"Kaiti SC", "KaiTi", "STKaiti", serif' },
];

const ANIM_OPTIONS: [NovelPageAnim, string][] = [
  ['cover', '覆盖'],
  ['slide', '平移'],
  ['scroll', '上下'],
  ['none', '无动画'],
];

const LINE_HEIGHTS: [number, string][] = [
  [1.55, '紧凑'],
  [1.85, '适中'],
  [2.1, '舒适'],
  [2.35, '宽松'],
];

export const NovelSettingsSheet: React.FC<NovelSettingsSheetProps> = ({
  open,
  settings,
  paper,
  pageAnim,
  autoScrolling,
  onUpdateSettings,
  onSelectPageAnim,
  onToggleAutoScroll,
  onClose,
}) => {
  if (!open) return null;

  const brightness = settings.novelBrightness ?? 1;
  const eyeCare = Boolean(settings.novelEyeCare);

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/25"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: paper.panelBg,
          borderColor: paper.panelBorder,
          color: paper.text,
          paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
        }}
        className="w-full max-w-xl rounded-t-3xl border-t px-5 pt-5 shadow-2xl backdrop-blur-md space-y-4"
      >
        {/* Row 1: Brightness + Eye Care */}
        <div className="flex items-center gap-3">
          <span style={{ color: paper.muted }} className="w-10 shrink-0 text-xs">
            亮度
          </span>
          <div className="flex flex-1 items-center gap-2">
            <Sun className="h-3.5 w-3.5 opacity-60" />
            <input
              type="range"
              min={0.35}
              max={1}
              step={0.05}
              value={brightness}
              onChange={(e) => onUpdateSettings({ novelBrightness: Number(e.target.value) })}
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full accent-amber-600"
              style={{ backgroundColor: paper.panelSurface }}
            />
          </div>
          <button
            type="button"
            onClick={() => onUpdateSettings({ novelEyeCare: !eyeCare })}
            style={{
              backgroundColor: eyeCare ? 'rgba(217, 119, 6, 0.22)' : paper.panelSurface,
              borderColor: eyeCare ? 'rgba(217, 119, 6, 0.6)' : 'transparent',
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium"
          >
            <Eye className="h-3.5 w-3.5" />
            护眼模式
          </button>
        </div>

        {/* Row 2: Font Size */}
        <div className="flex items-center gap-3">
          <span style={{ color: paper.muted }} className="w-10 shrink-0 text-xs">
            字号
          </span>
          <div className="flex flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ novelFontSize: Math.max(14, settings.novelFontSize - 1) })
              }
              style={{ backgroundColor: paper.panelSurface }}
              className="flex-1 rounded-full py-1.5 text-xs font-semibold active:opacity-75"
            >
              A-
            </button>
            <span className="w-9 text-center text-xs font-medium tabular-nums">
              {settings.novelFontSize}
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ novelFontSize: Math.min(30, settings.novelFontSize + 1) })
              }
              style={{ backgroundColor: paper.panelSurface }}
              className="flex-1 rounded-full py-1.5 text-xs font-semibold active:opacity-75"
            >
              A+
            </button>
          </div>
        </div>

        {/* Row 2b: Font Family (All Fonts Visible) */}
        <div className="flex items-center gap-3">
          <span style={{ color: paper.muted }} className="w-10 shrink-0 text-xs">
            字体
          </span>
          <div
            style={{ backgroundColor: paper.panelSurface }}
            className="grid flex-1 grid-cols-3 rounded-full p-0.5 text-xs"
          >
            {FONT_OPTIONS.map((opt) => {
              const active = settings.novelFontFamily === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ novelFontFamily: opt.id })}
                  style={{
                    backgroundColor: active ? paper.bg : 'transparent',
                    color: paper.text,
                    fontFamily: opt.family,
                  }}
                  className={`rounded-full py-1.5 font-medium transition ${
                    active ? 'shadow-sm' : 'opacity-70'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 3: Reading Paper Colors */}
        <div className="flex items-center gap-3">
          <span style={{ color: paper.muted }} className="w-10 shrink-0 text-xs">
            颜色
          </span>
          <div className="flex flex-1 items-center justify-between gap-2">
            {NOVEL_PAPER_PRESETS.map((preset) => {
              const active = paper.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.label}
                  onClick={() => onUpdateSettings({ novelPaperTheme: preset.id })}
                  style={{
                    backgroundColor: preset.bg,
                    borderColor: active ? paper.text : paper.panelBorder,
                  }}
                  className={`h-8 w-8 rounded-full border-2 transition ${
                    active ? 'scale-110 shadow-md' : 'opacity-90'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Row 4: Page-Turn Mode */}
        <div className="flex items-center gap-3">
          <span style={{ color: paper.muted }} className="w-10 shrink-0 text-xs">
            翻页
          </span>
          <div
            style={{ backgroundColor: paper.panelSurface }}
            className="grid flex-1 grid-cols-4 rounded-full p-0.5 text-xs"
          >
            {ANIM_OPTIONS.map(([id, label]) => {
              const active = pageAnim === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectPageAnim(id)}
                  style={{
                    backgroundColor: active ? paper.bg : 'transparent',
                    color: paper.text,
                  }}
                  className={`rounded-full py-1.5 font-medium transition ${
                    active ? 'shadow-sm' : 'opacity-70'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 5: Line Height */}
        <div className="flex items-center gap-3">
          <span style={{ color: paper.muted }} className="w-10 shrink-0 text-xs">
            行距
          </span>
          <div
            style={{ backgroundColor: paper.panelSurface }}
            className="grid flex-1 grid-cols-4 rounded-full p-0.5 text-xs"
          >
            {LINE_HEIGHTS.map(([val, label]) => {
              const active = Math.abs(settings.novelLineHeight - val) < 0.12;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => onUpdateSettings({ novelLineHeight: val })}
                  style={{
                    backgroundColor: active ? paper.bg : 'transparent',
                    color: paper.text,
                  }}
                  className={`rounded-full py-1.5 font-medium transition ${
                    active ? 'shadow-sm' : 'opacity-70'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 6: Auto-Read Button */}
        <button
          type="button"
          onClick={() => {
            if (pageAnim !== 'scroll') onSelectPageAnim('scroll');
            onToggleAutoScroll();
            onClose();
          }}
          style={{ backgroundColor: paper.panelSurface }}
          className="flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-medium active:opacity-80"
        >
          {autoScrolling ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {autoScrolling ? '暂停自动阅读' : '开启自动阅读'}
        </button>
      </div>
    </div>
  );
};
