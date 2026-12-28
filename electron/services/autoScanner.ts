import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AutoScanOptions,
  AutoScanProgress,
  DiscoveredItem,
} from '../../src/shared/types';
import { getArchiveType, getExtension, isImageFile, naturalCompare } from '../utils/naturalSort';
import { readLocalImageDimensions } from '../utils/imageSize';
import { inspectZipForComic, listArchiveImages } from './archiveService';

const IGNORED_DIRS = new Set([
  'windows',
  'program files',
  'program files (x86)',
  'programdata',
  '$recycle.bin',
  'system volume information',
  'appdata',
  'oem',
  'recovery',
  'perflogs',
  'msocache',
  'intel',
  'amd',
  'nvidia',
  'drivers',
  'windowsapps',
  'node_modules',
  '.git',
  '.vscode',
  '.idea',
  '.gemini',
  '.cursor',
  '.claude',
  'dist',
  'build',
  'release',
  'dcim',
  'camera',
  'screenshots',
  'wechat files',
  'tencent files',
  'temp',
  'tmp',
  'cache',
  'logs',
  'log',
  'crash',
  'dumps',
  '__pycache__',
  'lang',
  'langs',
  'locale',
  'locales',
  'skin',
  'skins',
  'theme',
  'themes',
  'icons',
  'icon',
  'sprites',
  'textures',
  'assets',
  'resources',
  'steamlibrary',
  'steam',
  'epic games',
  'xboxgames',
  'riot games',
  'mihoyo',
  'venv',
  '.venv',
  'site-packages',
  'anaconda3',
  'miniconda3',
  'scoop',
  'chocolatey',
  'packages',
  'default',
  'public',
  'all users',
  'apps',
  'scratch',
  'brain',
  'bcutvideoframes',
  'jianyingpro drafts',
  'capcut drafts',
  '7-zip',
]);

const IGNORED_DIR_SUBSTR_RE =
  /(?:videoframes|thumbnails?|thumbs|cache|backup|driver|skins?|icons?|sprites?|textures?|locales?|scratch|drafts|logs?)$/i;
const PHOTO_NAME_RE =
  /^(?:img|dsc|pxl|mvimg|vid|mmexport|wx_camera|screenshot|screen_shot|snipaste|frame|thumb|微信图片|屏幕截图|截屏)[_\-\s]?\d/i;
const SEQ_NAME_RE = /^(?:p|page|img|ch|vol)?[_\-\s]?\d{1,6}$/i;
const CHAPTER_DIR_RE =
  /^(?:第[零一二两三四五六七八九十百千万〇0-9]+[话話章回卷集部篇]|ch(?:apter)?[\s._-]?\d+|vol(?:ume)?[\s._-]?\d+|ep(?:isode)?[\s._-]?\d+|\d{1,4})$/i;
const IGNORED_TXT_RE =
  /^(?:readme|license|changelog|notice|todo|requirements|robots|humans|authors|contributing|package|tsconfig|log|error|debug|powercfg|config|settings|prompt|transcript|output|context|ctx|dump|report|summary|notes?)/i;
const NON_COMIC_EXTS = new Set([
  '.mp4',
  '.mkv',
  '.mov',
  '.avi',
  '.exe',
  '.dll',
  '.msi',
  '.docx',
  '.xlsx',
  '.pptx',
  '.psd',
]);
const SOFTWARE_MARKER_EXTS = new Set(['.exe', '.dll', '.sys', '.msi']);

const MAX_GENERIC_ARCHIVE_BYTES = 500 * 1024 * 1024;
const MIN_TXT_NOVEL_BYTES = 50 * 1024;
const MIN_COMIC_IMAGE_WIDTH = 380;

function decodeSample(buf: Buffer): string {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(buf.subarray(2));
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(buf.subarray(2));
  }
  try {
    const start =
      buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf ? 3 : 0;
    return new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(start));
  } catch {
    return new TextDecoder('gb18030').decode(buf);
  }
}

/**
 * Inspect first 16KB of a .txt file to distinguish real novels from
 * config dumps, logs, localization files, code, and AI working notes.
 */
async function looksLikeTxtNovel(filePath: string): Promise<boolean> {
  try {
    const fh = await fs.open(filePath, 'r');
    let sample = '';
    try {
      const buf = Buffer.alloc(16384);
      const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
      if (bytesRead < 512) return false;
      // Reject binary files masquerading as .txt (null bytes in non-UTF16)
      const isUtf16 =
        (buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff);
      if (!isUtf16 && buf.subarray(0, Math.min(bytesRead, 1024)).includes(0x00)) {
        return false;
      }
      sample = decodeSample(buf.subarray(0, bytesRead));
    } finally {
      await fh.close();
    }

    const lines = sample
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 5) return false;

    // 1. Reject structured/technical/AI-artifact text
    let techLines = 0;
    const techLineRe =
      /(?:https?:\/\/|[a-z]:\\|0x[0-9a-f]{4,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}|^\s*(?:\{|\[|\]|\}|```|##+\s|import\s|export\s|const\s|function\s|def\s|class\s|SELECT\s|\[(?:INFO|WARN|ERROR|DEBUG)\])|\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}|^\s*[\w.-]+\s*[:=]\s*[\w"'{[])/i;
    for (const l of lines) {
      if (techLineRe.test(l)) techLines++;
    }
    if (techLines / lines.length >= 0.15) return false;

    // 2. Check narrative prose signals (Chinese or English)
    const cjkChars = (sample.match(/[\u4e00-\u9fff]/g) ?? []).length;
    const cjkPunct = (sample.match(/[。，！？“”《》…]/g) ?? []).length;
    const hasChapterHeading =
      /(?:第[零一二两三四五六七八九十百千万〇0-9]{1,7}[章回节卷集]|Chapter\s+\d+)/i.test(sample);

    if (cjkChars >= 400) {
      // Real Chinese novel prose has rich narrative punctuation & reasonable paragraph lengths
      const avgLineLen = lines.reduce((s, l) => s + l.length, 0) / lines.length;
      const punctRatio = cjkPunct / cjkChars;
      if (punctRatio < 0.035) return false;
      if (avgLineLen < 18 && !hasChapterHeading) return false;
      return true;
    }

    // English novel check
    const sentences = (sample.match(/[.!?]["']?\s+[A-Z]/g) ?? []).length;
    const avgLineLen = lines.reduce((s, l) => s + l.length, 0) / lines.length;
    return sentences >= 18 && avgLineLen >= 35;
  } catch {
    return false;
  }
}

async function evaluateImageFolder(
  dirPath: string,
  imageNames: string[],
  otherFileNames: string[]
): Promise<{ isComic: boolean; reason: string; confidence: 'high' | 'medium' }> {
  if (imageNames.length < 12) {
    return { isComic: false, reason: '', confidence: 'medium' };
  }

  const badFiles = otherFileNames.filter((f) => NON_COMIC_EXTS.has(getExtension(f)));
  if (badFiles.length >= 2) {
    return { isComic: false, reason: '', confidence: 'medium' };
  }

  let photoHits = 0;
  let seqHits = 0;
  let webpHits = 0;
  for (const name of imageNames) {
    const stem = path.parse(name).name;
    if (PHOTO_NAME_RE.test(stem)) photoHits++;
    if (SEQ_NAME_RE.test(stem)) seqHits++;
    if (getExtension(name) === '.webp') webpHits++;
  }

  if (photoHits / imageNames.length >= 0.3) {
    return { isComic: false, reason: '', confidence: 'medium' };
  }

  const sampleStep = Math.max(1, Math.floor(imageNames.length / 6));
  const widths: number[] = [];
  let verticalCount = 0;
  for (let i = 0; i < imageNames.length && widths.length < 6; i += sampleStep) {
    const dim = await readLocalImageDimensions(path.join(dirPath, imageNames[i]));
    if (dim && dim.width > 0 && dim.height > 0) {
      widths.push(dim.width);
      if (dim.height / dim.width >= 1.15) verticalCount++;
    }
  }

  if (widths.length < 3) {
    return { isComic: false, reason: '', confidence: 'medium' };
  }

  // Reject tiny thumbnails / video frames / UI icons (< 380px)
  const sortedWidths = [...widths].sort((a, b) => a - b);
  const medianWidth = sortedWidths[Math.floor(sortedWidths.length / 2)];
  if (medianWidth < MIN_COMIC_IMAGE_WIDTH) {
    return { isComic: false, reason: '', confidence: 'medium' };
  }

  let uniformWidth = 0;
  const freq = new Map<number, number>();
  for (const w of widths) freq.set(w, (freq.get(w) ?? 0) + 1);
  for (const [w, count] of freq.entries()) {
    if (count >= Math.ceil(widths.length * 0.6)) {
      uniformWidth = w;
      break;
    }
  }

  let score = 0;
  const tags: string[] = [];
  if (seqHits / imageNames.length >= 0.65) {
    score += 3;
    tags.push('连续页码');
  }
  if (uniformWidth >= MIN_COMIC_IMAGE_WIDTH) {
    score += 3;
    tags.push(`统一宽 ${uniformWidth}px`);
  }
  if (verticalCount / widths.length >= 0.7) {
    score += 2;
    tags.push('竖版比例');
  }
  if (webpHits / imageNames.length >= 0.5) {
    score += 2;
    tags.push('WebP');
  }
  if (imageNames.length >= 25) score += 1;

  if (score >= 5) {
    return {
      isComic: true,
      reason: `单话漫画 · ${imageNames.length}页 (${tags.slice(0, 2).join(' / ')})`,
      confidence: score >= 7 ? 'high' : 'medium',
    };
  }
  return { isComic: false, reason: '', confidence: 'medium' };
}

export async function runAutoScan(
  options: AutoScanOptions,
  existingPaths: Set<string>,
  onProgress: (p: AutoScanProgress) => void,
  isCancelled: () => boolean
): Promise<DiscoveredItem[]> {
  const results: DiscoveredItem[] = [];
  const maxDepth = options.maxDepth ?? 6;
  let scannedDirs = 0;
  let lastReport = 0;

  const report = (dir: string, force = false) => {
    const now = Date.now();
    if (force || now - lastReport > 120) {
      lastReport = now;
      onProgress({ scanningDir: dir, scannedDirs, foundCount: results.length });
    }
  };

  const isPathInShelf = (targetPath: string): boolean => {
    const norm = path.resolve(targetPath).toLowerCase();
    if (existingPaths.has(norm)) return true;
    for (const ep of existingPaths) {
      if (ep && (norm.startsWith(`${ep}${path.sep}`) || norm.startsWith(`${ep}/`))) {
        return true;
      }
    }
    return false;
  };

  async function walk(dirPath: string, depth: number): Promise<void> {
    if (isCancelled() || depth > maxDepth) return;
    scannedDirs++;
    report(dirPath);

    const entries = await fs.readdir(dirPath, { withFileTypes: true }).catch(() => null);
    if (!entries) return;

    const subDirs: string[] = [];
    const directImages: string[] = [];
    const otherFiles: string[] = [];
    let hasSoftwareBinaries = false;

    for (const e of entries) {
      if (e.name.startsWith('.') || e.name.startsWith('_')) continue;
      if (e.isSymbolicLink()) continue;
      const full = path.join(dirPath, e.name);

      if (e.isDirectory()) {
        const lower = e.name.toLowerCase();
        if (!IGNORED_DIRS.has(lower) && !IGNORED_DIR_SUBSTR_RE.test(lower)) {
          subDirs.push(full);
        }
      } else if (e.isFile()) {
        const ext = getExtension(e.name);
        if (depth > 0 && SOFTWARE_MARKER_EXTS.has(ext)) {
          hasSoftwareBinaries = true;
        }
        if (isImageFile(e.name)) directImages.push(e.name);
        else otherFiles.push(e.name);
      }
    }

    // Skip software installation folders completely (e.g. C:\7-Zip, driver folders)
    if (hasSoftwareBinaries) return;

    // 1. Multi-chapter comic folder check
    if (options.includeComicFolders && subDirs.length >= 2 && depth > 0) {
      let chapterLikeDirs = 0;
      let validImageDirs = 0;
      const checkSample = subDirs.slice(0, 10);
      for (const sd of checkSample) {
        if (CHAPTER_DIR_RE.test(path.basename(sd))) chapterLikeDirs++;
        const subEntries = await fs.readdir(sd, { withFileTypes: true }).catch(() => []);
        const imgs = subEntries.filter((x) => x.isFile() && isImageFile(x.name));
        if (imgs.length >= 12) {
          const dim = await readLocalImageDimensions(path.join(sd, imgs[0].name));
          if (dim && dim.width >= MIN_COMIC_IMAGE_WIDTH) validImageDirs++;
        }
      }

      if (
        validImageDirs >= 2 &&
        (chapterLikeDirs >= 2 || validImageDirs / checkSample.length >= 0.7)
      ) {
        const subInShelfCount = subDirs.filter((sd) => isPathInShelf(sd)).length;
        const allSubsInShelf =
          subDirs.length > 0 && subInShelfCount >= Math.ceil(subDirs.length * 0.9);
        results.push({
          path: path.resolve(dirPath),
          title: path.basename(dirPath),
          kind: 'comic',
          sourceType: 'folder',
          reason: `多话漫画目录 · 约 ${subDirs.length} 话`,
          confidence: 'high',
          alreadyInShelf: isPathInShelf(dirPath) || allSubsInShelf,
        });
        return;
      }
    }

    // 2. Single-chapter comic folder check
    if (options.includeComicFolders && directImages.length >= 12 && depth > 0) {
      const verdict = await evaluateImageFolder(
        dirPath,
        directImages.sort(naturalCompare),
        otherFiles
      );
      if (verdict.isComic) {
        results.push({
          path: path.resolve(dirPath),
          title: path.basename(dirPath),
          kind: 'comic',
          sourceType: 'folder',
          reason: verdict.reason,
          confidence: verdict.confidence,
          alreadyInShelf: isPathInShelf(dirPath),
        });
      }
    }

    // 3. Novels & comic archives
    for (const name of otherFiles) {
      if (isCancelled()) return;
      const full = path.join(dirPath, name);
      const ext = getExtension(name);

      if (options.includeNovels && (ext === '.epub' || ext === '.txt')) {
        const stat = await fs.stat(full).catch(() => null);
        if (!stat) continue;
        if (ext === '.txt') {
          const stem = path.parse(name).name;
          if (stat.size < MIN_TXT_NOVEL_BYTES || IGNORED_TXT_RE.test(stem)) continue;
          if (!(await looksLikeTxtNovel(full))) continue;
        }
        const sizeMb = (stat.size / (1024 * 1024)).toFixed(stat.size >= 1024 * 1024 ? 1 : 2);
        results.push({
          path: path.resolve(full),
          title: path.parse(name).name,
          kind: 'novel',
          sourceType: ext === '.epub' ? 'epub' : 'txt',
          reason: ext === '.epub' ? `EPUB 电子书 · ${sizeMb} MB` : `TXT 小说 · ${sizeMb} MB`,
          confidence: 'high',
          sizeBytes: stat.size,
          alreadyInShelf: isPathInShelf(full),
        });
        continue;
      }

      if (options.includeArchives) {
        const arcType = getArchiveType(full);
        if (!arcType) continue;
        const isDedicated = ext === '.cbz' || ext === '.cbr' || ext === '.cb7';
        if (isDedicated) {
          results.push({
            path: path.resolve(full),
            title: path.parse(name).name,
            kind: 'comic',
            sourceType: arcType,
            reason: `${ext.slice(1).toUpperCase()} 专用漫画包`,
            confidence: 'high',
            alreadyInShelf: isPathInShelf(full),
          });
        } else {
          const stat = await fs.stat(full).catch(() => null);
          if (!stat || stat.size < 400 * 1024 || stat.size > MAX_GENERIC_ARCHIVE_BYTES) continue;

          if (arcType === 'zip') {
            const check = inspectZipForComic(full, 12, MIN_COMIC_IMAGE_WIDTH);
            if (!check.ok || stat.size / check.imageCount < 12 * 1024) continue;
            results.push({
              path: path.resolve(full),
              title: path.parse(name).name,
              kind: 'comic',
              sourceType: 'zip',
              reason: `ZIP 漫画包 · ${check.imageCount} 页`,
              confidence: check.imageCount >= 15 ? 'high' : 'medium',
              sizeBytes: stat.size,
              alreadyInShelf: isPathInShelf(full),
            });
          } else {
            const imgs = await listArchiveImages(full, arcType).catch(() => []);
            if (imgs.length >= 12 && stat.size / imgs.length >= 12 * 1024) {
              results.push({
                path: path.resolve(full),
                title: path.parse(name).name,
                kind: 'comic',
                sourceType: arcType,
                reason: `${arcType.toUpperCase()} 漫画包 · ${imgs.length} 页`,
                confidence: imgs.length >= 15 ? 'high' : 'medium',
                sizeBytes: stat.size,
                alreadyInShelf: isPathInShelf(full),
              });
            }
          }
        }
      }
    }

    for (const sd of subDirs) {
      await walk(sd, depth + 1);
    }
  }

  const visited = new Set<string>();
  for (const root of options.rootDirs) {
    if (isCancelled()) break;
    const resolved = path.resolve(root);
    const key = resolved.toLowerCase();
    if (visited.has(key)) continue;
    visited.add(key);
    await walk(resolved, 0);
  }
  report(options.rootDirs[options.rootDirs.length - 1] ?? '', true);
  return results;
}
