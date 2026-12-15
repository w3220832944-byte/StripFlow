import type { NovelPaperTheme } from '../shared/types';

export interface NovelPaperPreset {
  id: Exclude<NovelPaperTheme, 'default'>;
  label: string;
  bg: string;
  text: string;
  muted: string;
  panelBg: string;
  panelSurface: string;
  panelBorder: string;
  isDark: boolean;
}

export const NOVEL_PAPER_PRESETS: NovelPaperPreset[] = [
  {
    id: 'white',
    label: '纯白',
    bg: '#f5f5f5',
    text: '#1f1f23',
    muted: '#71717a',
    panelBg: 'rgba(248, 248, 250, 0.96)',
    panelSurface: 'rgba(0, 0, 0, 0.06)',
    panelBorder: 'rgba(0, 0, 0, 0.1)',
    isDark: false,
  },
  {
    id: 'parchment',
    label: '羊皮纸',
    bg: '#ddd2ba',
    text: '#2c2419',
    muted: '#6f624d',
    panelBg: 'rgba(218, 206, 180, 0.97)',
    panelSurface: 'rgba(44, 36, 25, 0.09)',
    panelBorder: 'rgba(44, 36, 25, 0.14)',
    isDark: false,
  },
  {
    id: 'green',
    label: '护眼绿',
    bg: '#cee0cf',
    text: '#1e2c20',
    muted: '#586d5b',
    panelBg: 'rgba(202, 222, 204, 0.97)',
    panelSurface: 'rgba(30, 44, 32, 0.08)',
    panelBorder: 'rgba(30, 44, 32, 0.13)',
    isDark: false,
  },
  {
    id: 'blue',
    label: '冰川蓝',
    bg: '#d5dfe8',
    text: '#1b2634',
    muted: '#596a7e',
    panelBg: 'rgba(210, 221, 232, 0.97)',
    panelSurface: 'rgba(27, 38, 52, 0.08)',
    panelBorder: 'rgba(27, 38, 52, 0.13)',
    isDark: false,
  },
  {
    id: 'night',
    label: '夜读灰',
    bg: '#1c1d21',
    text: '#c8cad0',
    muted: '#7a7e88',
    panelBg: 'rgba(28, 29, 34, 0.97)',
    panelSurface: 'rgba(255, 255, 255, 0.08)',
    panelBorder: 'rgba(255, 255, 255, 0.1)',
    isDark: true,
  },
  {
    id: 'oled',
    label: '极夜黑',
    bg: '#000000',
    text: '#a8abb3',
    muted: '#666972',
    panelBg: 'rgba(18, 18, 20, 0.97)',
    panelSurface: 'rgba(255, 255, 255, 0.08)',
    panelBorder: 'rgba(255, 255, 255, 0.1)',
    isDark: true,
  },
];

export function getNovelPaper(id?: NovelPaperTheme): NovelPaperPreset {
  const found = NOVEL_PAPER_PRESETS.find((p) => p.id === id);
  return found ?? NOVEL_PAPER_PRESETS[1]; // default parchment for cozy reading, or caller can override
}
