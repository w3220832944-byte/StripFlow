import path from 'node:path';
import AdmZip from 'adm-zip';
import type { NovelChapter, NovelDetail } from '../../src/shared/types';
import { buildArchivePageUrl, makeBookId } from './comicScanner';

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function getAttr(tag: string, name: string): string | null {
  const re = new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i');
  const m = tag.match(re);
  return m ? decodeXmlEntities(m[1]) : null;
}

function resolveZipPath(baseDir: string, href: string): string {
  const clean = decodeURIComponent(href.split('#')[0].split('?')[0]);
  const joined = baseDir ? `${baseDir}/${clean}` : clean;
  const parts: string[] = [];
  for (const seg of joined.replace(/\\/g, '/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

function sanitizeAndRewriteHtml(
  rawHtml: string,
  epubPath: string,
  chapterEntryDir: string
): { title: string | null; bodyHtml: string } {
  const titleMatch =
    rawHtml.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i) ||
    rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const extractedTitle = titleMatch
    ? decodeXmlEntities(titleMatch[1].replace(/<[^>]+>/g, '').trim())
    : null;

  const bodyMatch = rawHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  let body = bodyMatch ? bodyMatch[1] : rawHtml;

  // Strip scripts, styles, and inline event handlers
  body = body
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/\son[a-z]+\s*=\s*["'][^"']*["']/gi, '');

  // Rewrite <img src="..."> and SVG <image xlink:href="..."> to comic://archive/
  body = body.replace(
    /(<(?:img|image)\b[^>]*?\s(?:src|xlink:href|href)\s*=\s*["'])([^"']+)(["'])/gi,
    (_full, prefix: string, rawSrc: string, suffix: string) => {
      if (/^(https?:|data:|comic:)/i.test(rawSrc)) {
        return `${prefix}${rawSrc}${suffix}`;
      }
      const entry = resolveZipPath(chapterEntryDir, rawSrc);
      const url = buildArchivePageUrl(epubPath, 'zip', entry);
      return `${prefix}${url}${suffix}`;
    }
  );

  return { title: extractedTitle, bodyHtml: body.trim() };
}

function parseNcxTitles(ncxXml: string, ncxDir: string): Map<string, string> {
  const map = new Map<string, string>();
  const navRe = /<navPoint\b[\s\S]*?<text>([\s\S]*?)<\/text>[\s\S]*?<content\b[^>]*src=["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = navRe.exec(ncxXml)) !== null) {
    const label = decodeXmlEntities(m[1].replace(/<[^>]+>/g, '').trim());
    const entry = resolveZipPath(ncxDir, m[2]);
    if (label && entry && !map.has(entry)) {
      map.set(entry, label);
    }
  }
  return map;
}

export async function parseEpubNovel(
  filePath: string,
  libraryId?: string
): Promise<NovelDetail | null> {
  const resolved = path.resolve(filePath);
  let zip: AdmZip;
  try {
    zip = new AdmZip(resolved);
  } catch {
    return null;
  }

  const containerEntry = zip.getEntry('META-INF/container.xml');
  if (!containerEntry) return null;
  const containerXml = containerEntry.getData().toString('utf-8');
  const rootMatch = containerXml.match(/full-path\s*=\s*["']([^"']+)["']/i);
  if (!rootMatch) return null;

  const opfPath = rootMatch[1];
  const opfEntry = zip.getEntry(opfPath);
  if (!opfEntry) return null;

  const opfXml = opfEntry.getData().toString('utf-8');
  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';

  const titleMatch = opfXml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i);
  const authorMatch = opfXml.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i);
  const title = titleMatch
    ? decodeXmlEntities(titleMatch[1].replace(/<[^>]+>/g, '').trim())
    : path.parse(resolved).name;
  const author = authorMatch
    ? decodeXmlEntities(authorMatch[1].replace(/<[^>]+>/g, '').trim())
    : undefined;

  // Parse manifest items
  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
  const itemRe = /<item\b[^>]*>/gi;
  let itemMatch: RegExpExecArray | null;
  while ((itemMatch = itemRe.exec(opfXml)) !== null) {
    const tag = itemMatch[0];
    const id = getAttr(tag, 'id');
    const href = getAttr(tag, 'href');
    const mediaType = getAttr(tag, 'media-type') ?? '';
    const properties = getAttr(tag, 'properties') ?? '';
    if (id && href) manifest.set(id, { href, mediaType, properties });
  }

  // Locate cover image
  let coverEntryPath: string | null = null;
  const coverMeta = opfXml.match(/<meta\b[^>]*name=["']cover["'][^>]*>/i);
  if (coverMeta) {
    const coverId = getAttr(coverMeta[0], 'content');
    const item = coverId ? manifest.get(coverId) : undefined;
    if (item) coverEntryPath = resolveZipPath(opfDir, item.href);
  }
  if (!coverEntryPath) {
    for (const item of manifest.values()) {
      if (item.properties.includes('cover-image') && item.mediaType.startsWith('image/')) {
        coverEntryPath = resolveZipPath(opfDir, item.href);
        break;
      }
    }
  }
  const coverUrl = coverEntryPath
    ? buildArchivePageUrl(resolved, 'zip', coverEntryPath)
    : null;

  // Optional NCX chapter titles
  let ncxTitles = new Map<string, string>();
  for (const item of manifest.values()) {
    if (item.mediaType === 'application/x-dtbncx+xml' || item.href.endsWith('.ncx')) {
      const ncxPath = resolveZipPath(opfDir, item.href);
      const ncxEntry = zip.getEntry(ncxPath);
      if (ncxEntry) {
        const ncxDir = ncxPath.includes('/') ? ncxPath.slice(0, ncxPath.lastIndexOf('/')) : '';
        ncxTitles = parseNcxTitles(ncxEntry.getData().toString('utf-8'), ncxDir);
      }
      break;
    }
  }

  // Read spine chapters in order
  const chapters: NovelChapter[] = [];
  const spineRe = /<itemref\b[^>]*>/gi;
  let spineMatch: RegExpExecArray | null;
  while ((spineMatch = spineRe.exec(opfXml)) !== null) {
    const idref = getAttr(spineMatch[0], 'idref');
    if (!idref) continue;
    const item = manifest.get(idref);
    if (!item) continue;

    const entryPath = resolveZipPath(opfDir, item.href);
    const entry = zip.getEntry(entryPath);
    if (!entry) continue;

    const entryDir = entryPath.includes('/') ? entryPath.slice(0, entryPath.lastIndexOf('/')) : '';
    const { title: htmlTitle, bodyHtml } = sanitizeAndRewriteHtml(
      entry.getData().toString('utf-8'),
      resolved,
      entryDir
    );
    if (!bodyHtml) continue;

    chapters.push({
      id: `epub-${chapters.length}`,
      title: ncxTitles.get(entryPath) || htmlTitle || `第 ${chapters.length + 1} 章`,
      html: bodyHtml,
    });
  }

  if (chapters.length === 0) return null;

  return {
    id: makeBookId(resolved),
    kind: 'novel',
    title,
    author,
    sourcePath: resolved,
    sourceType: 'epub',
    libraryId,
    coverUrl,
    chapterCount: chapters.length,
    addedAt: Date.now(),
    chapters,
  };
}
