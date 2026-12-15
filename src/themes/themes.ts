import type { ThemeId } from '../shared/types';

export interface ThemePreset {
  id: ThemeId;
  label: string;
  description: string;
  swatch: string;
  isLight: boolean;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'dark',
    label: '暗夜黑',
    description: '沉浸深色，护眼省电',
    swatch: 'linear-gradient(135deg, #0c0c0d 0%, #1c1c22 100%)',
    isLight: false,
  },
  {
    id: 'light',
    label: '纸白',
    description: '清爽明亮，如纸质书页',
    swatch: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)',
    isLight: true,
  },
  {
    id: 'snow',
    label: '雪天',
    description: '冬日冰蓝 + 轻柔飘雪',
    swatch: 'linear-gradient(135deg, #dbeafe 0%, #f0f9ff 55%, #bfdbfe 100%)',
    isLight: true,
  },
  {
    id: 'sepia',
    label: '护眼米',
    description: '暖黄羊皮纸，久看舒适',
    swatch: 'linear-gradient(135deg, #f5efe0 0%, #e6d7b9 100%)',
    isLight: true,
  },
  {
    id: 'midnight',
    label: '深海夜',
    description: '深邃午夜蓝氛围',
    swatch: 'linear-gradient(135deg, #0b1220 0%, #172554 100%)',
    isLight: false,
  },
  {
    id: 'custom',
    label: '自定义图片',
    description: '导入本地图片铺满背景',
    swatch: 'linear-gradient(135deg, #6366f1 0%, #ec4899 50%, #f59e0b 100%)',
    isLight: false,
  },
];
