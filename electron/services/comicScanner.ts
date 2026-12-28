import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  BookDetail,
  BookSummary,
  ComicChapter,
  ComicPage,
  ComicSourceType,
  OpenBookResult,
} from '../../src/shared/types';
import { getArchiveType, getNovelType, isImageFile, naturalCompare } from '../utils/naturalSort';
import { readLocalImageWidth } from '../utils/imageSize';
import { listArchiveImages } from './archiveService';
import { parseTxtNovel } from './novelService';
import { parseEpubNovel } from './epubService';

export function makeBookId(sourcePath: string): string {
  const normalized = path.resolve(sourcePath).toLowerCase();
  return crypto.createHash('sha1').update(normalized).digest('hex').slice(0, 16);
}

export function buildLocalPageUrl(filePath: string): string {
  const params = new URLSearchParams({ p: filePath });
  return `comic://local/?${params.toString()}`;
}

export function buildArchivePageUrl(
  archivePath: string,
  archiveType: 'zip' | 'rar' | '7z',
  entryName: string
): string {
  const params = new URLSearchParams({
    a: archivePath,
    t: archiveType,
    e: entryName,
  });
  return `comic://archive/?${params.toString()}`;
}

async function listDirectImages(dirPath: string): Promise<string[]> {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && isImageFile(e.name))
    .map((e) => e.name)
    .sort(naturalCompare);
}

async function scanArchiveToChapters(
  archivePath: string,
  archiveType: 'zip' | 'rar' | '7z',
  fallbackTitle: string
): Promise<ComicChapter[]> {
  const entries = await listArchiveImages(archivePath, archiveType);
  if (entries.length === 0) return [];

  const groups = new Map<string, string[]>();
  for (const entry of entries) {
    const normalized = entry.replace(/\\/g, '/');
    const slash = normalized.lastIndexOf('/');
    const dir = slash >= 0 ? normalized.slice(0, slash) : '';
    const list = groups.get(dir) ?? [];
    list.push(entry);
    groups.set(dir, list);
  }

  const sortedDirs = Array.from(groups.keys()).sort(naturalCompare);
  return sortedDirs.map((dir, idx) => {
    const files = (groups.get(dir) ?? []).sort(naturalCompare);
    const chName = dir ? dir.split('/').pop() || dir : fallbackTitle;
    const pages: ComicPage[] = files.map((entry) => ({
      name: entry.split(/[\\/]/).pop() ?? entry,
      url: buildArchivePageUrl(archivePath, archiveType, entry),
    }));
    return {
      id: `ch-${idx}`,
      name: chName,
      pageCount: pages.length,
      width: 720,
      pages,
    };
  });
}

async function scanFolderToChapters(folderPath: string): Promise<ComicChapter[]> {
  const entries = await fs.readdir(folderPath, { withFileTypes: true });
  const chapters: ComicChapter[] = [];

  // 1. Direct images inside root folder
  const rootImages = entries
    .filter((e) => e.isFile() && isImageFile(e.name))
    .map((e) => e.name)
    .sort(naturalCompare);

  if (rootImages.length > 0) {
    const firstFile = path.join(folderPath, rootImages[0]);
    const width = await readLocalImageWidth(firstFile);
    chapters.push({
      id: 'ch-root',
      name: path.basename(folderPath),
      pageCount: rootImages.length,
      width,
      pages: rootImages.map((name) => ({
        name,
        url: buildLocalPageUrl(path.join(folderPath, name)),
      })),
    });
  }

  // 2. Subdirectories & chapter archives
  const subItems = entries
    .filter((e) => !e.name.startsWith('.') && !e.name.startsWith('_'))
    .sort((a, b) => naturalCompare(a.name, b.name));

  for (const item of subItems) {
    const fullPath = path.join(folderPath, item.name);
    if (item.isDirectory()) {
      const imgs = await listDirectImages(fullPath);
      if (imgs.length > 0) {
        const width = await readLocalImageWidth(path.join(fullPath, imgs[0]));
        chapters.push({
          id: `ch-${chapters.length}`,
          name: item.name,
          pageCount: imgs.length,
          width,
          pages: imgs.map((name) => ({
            name,
            url: buildLocalPageUrl(path.join(fullPath, name)),
          })),
        });
      }
    } else if (item.isFile()) {
      const arcType = getArchiveType(fullPath);
      if (arcType) {
        const arcChapters = await scanArchiveToChapters(
          fullPath,
          arcType,
          path.parse(item.name).name
        ).catch(() => []);
        for (const ch of arcChapters) {
          chapters.push({ ...ch, id: `ch-${chapters.length}` });
        }
      }
    }
  }

  return chapters;
}

export async function scanBookDetail(
  sourcePath: string,
  libraryId?: string
): Promise<OpenBookResult | null> {
  const resolved = path.resolve(sourcePath);
  const stat = await fs.stat(resolved).catch(() => null);
  if (!stat) return null;

  if (!stat.isDirectory()) {
    const novelType = getNovelType(resolved);
    if (novelType === 'txt') return parseTxtNovel(resolved, libraryId);
    if (novelType === 'epub') return parseEpubNovel(resolved, libraryId);
  }

  let sourceType: ComicSourceType;
  let title: string;
  let chapters: ComicChapter[];

  if (stat.isDirectory()) {
    sourceType = 'folder';
    title = path.basename(resolved);
    chapters = await scanFolderToChapters(resolved);
  } else {
    const arcType = getArchiveType(resolved);
    if (!arcType) return null;
    sourceType = arcType;
    title = path.parse(resolved).name;
    chapters = await scanArchiveToChapters(resolved, arcType, title);
  }

  if (chapters.length === 0) return null;

  const coverUrl = chapters[0]?.pages?.[0]?.url ?? null;
  const detail: BookDetail = {
    id: makeBookId(resolved),
    kind: 'comic',
    title,
    sourcePath: resolved,
    sourceType,
    libraryId,
    coverUrl,
    chapterCount: chapters.length,
    addedAt: Date.now(),
    chapters,
  };
  return detail;
}

export async function scanLibraryRoot(
  rootPath: string,
  libraryId: string
): Promise<BookSummary[]> {
  const resolved = path.resolve(rootPath);
  const entries = await fs.readdir(resolved, { withFileTypes: true }).catch(() => []);
  const candidates = entries
    .filter((e) => !e.name.startsWith('.') && !e.name.startsWith('_'))
    .sort((a, b) => naturalCompare(a.name, b.name));

  const results: BookSummary[] = [];
  for (const item of candidates) {
    const fullPath = path.join(resolved, item.name);
    if (!item.isDirectory() && !getArchiveType(fullPath) && !getNovelType(fullPath)) continue;
    const detail = await scanBookDetail(fullPath, libraryId).catch(() => null);
    if (detail) {
      const { chapters: _chapters, ...summary } = detail;
      results.push(summary);
    }
  }
  return results;
}
