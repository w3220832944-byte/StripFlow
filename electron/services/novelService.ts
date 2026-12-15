import fs from 'node:fs/promises';
import path from 'node:path';
import type { NovelChapter, NovelDetail } from '../../src/shared/types';
import { makeBookId } from './comicScanner';

const CHAPTER_HEADING_RE =
  /^\s*(第[零一二两三四五六七八九十百千万〇0-9]{1,8}[章回节卷集部话話篇][^\r\n]{0,40}|(?:序章|序言|楔子|引子|尾声|番外|后记|前言)[^\r\n]{0,30}|Chapter\s+\d+[^\r\n]{0,40}|(?:Prologue|Epilogue)[^\r\n]{0,30})\s*$/i;

function decodeTextBuffer(buf: Buffer): string {
  // UTF-16 LE/BE BOM
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(buf.subarray(2));
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(buf.subarray(2));
  }
  // UTF-8 BOM or strict UTF-8
  try {
    const start =
      buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf ? 3 : 0;
    return new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(start));
  } catch {
    // Fallback to GB18030 (superset of GBK & GB2312)
    return new TextDecoder('gb18030').decode(buf);
  }
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\u3000\s]+/, '').trimEnd())
    .filter((line) => line.length > 0);
}

function splitBySize(paragraphs: string[], chunkChars = 8000): NovelChapter[] {
  const chapters: NovelChapter[] = [];
  let current: string[] = [];
  let count = 0;

  for (const p of paragraphs) {
    current.push(p);
    count += p.length;
    if (count >= chunkChars) {
      chapters.push({
        id: `txt-${chapters.length}`,
        title: `第 ${chapters.length + 1} 部分`,
        paragraphs: current,
      });
      current = [];
      count = 0;
    }
  }
  if (current.length > 0) {
    chapters.push({
      id: `txt-${chapters.length}`,
      title: chapters.length === 0 ? '正文' : `第 ${chapters.length + 1} 部分`,
      paragraphs: current,
    });
  }
  return chapters;
}

export async function parseTxtNovel(
  filePath: string,
  libraryId?: string
): Promise<NovelDetail | null> {
  const resolved = path.resolve(filePath);
  const buf = await fs.readFile(resolved).catch(() => null);
  if (!buf || buf.length === 0) return null;

  const text = decodeTextBuffer(buf);
  const lines = text.split(/\r?\n/);

  const chapters: NovelChapter[] = [];
  let currentTitle = '序 / 前言';
  let currentBuf: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (trimmed.length <= 50 && CHAPTER_HEADING_RE.test(trimmed)) {
      if (currentBuf.length > 0) {
        chapters.push({
          id: `txt-${chapters.length}`,
          title: currentTitle,
          paragraphs: currentBuf,
        });
      }
      currentTitle = trimmed;
      currentBuf = [];
    } else {
      currentBuf.push(rawLine.replace(/^[\u3000\s]+/, '').trimEnd());
    }
  }

  if (currentBuf.length > 0) {
    chapters.push({
      id: `txt-${chapters.length}`,
      title: currentTitle,
      paragraphs: currentBuf,
    });
  }

  const finalChapters =
    chapters.length >= 2 ? chapters : splitBySize(splitParagraphs(text));

  if (finalChapters.length === 0) return null;

  return {
    id: makeBookId(resolved),
    kind: 'novel',
    title: path.parse(resolved).name,
    sourcePath: resolved,
    sourceType: 'txt',
    libraryId,
    coverUrl: null,
    chapterCount: finalChapters.length,
    addedAt: Date.now(),
    chapters: finalChapters,
  };
}
