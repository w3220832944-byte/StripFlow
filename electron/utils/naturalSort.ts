/**
 * Natural sorting for comic chapter names and image filenames.
 * Handles zero-padded numbers, unpadded numbers, and common CJK chapter prefixes.
 */
const collator = new Intl.Collator(['zh-CN', 'en'], {
  numeric: true,
  sensitivity: 'base',
});

export function naturalCompare(a: string, b: string): number {
  return collator.compare(a, b);
}

const IMAGE_EXTENSIONS = new Set([
  '.webp',
  '.jpg',
  '.jpeg',
  '.png',
  '.avif',
  '.gif',
  '.bmp',
  '.jfif',
]);

const ARCHIVE_EXTENSIONS = new Map<string, 'zip' | 'rar' | '7z'>([
  ['.zip', 'zip'],
  ['.cbz', 'zip'],
  ['.rar', 'rar'],
  ['.cbr', 'rar'],
  ['.7z', '7z'],
  ['.cb7', '7z'],
]);

export function getExtension(filePath: string): string {
  const dot = filePath.lastIndexOf('.');
  if (dot < 0) return '';
  return filePath.slice(dot).toLowerCase();
}

export function isImageFile(fileName: string): boolean {
  const base = fileName.split(/[\\/]/).pop() ?? fileName;
  if (base.startsWith('.') || base.startsWith('__MACOSX')) return false;
  return IMAGE_EXTENSIONS.has(getExtension(base));
}

export function getArchiveType(filePath: string): 'zip' | 'rar' | '7z' | null {
  return ARCHIVE_EXTENSIONS.get(getExtension(filePath)) ?? null;
}

export function getNovelType(filePath: string): 'txt' | 'epub' | null {
  const ext = getExtension(filePath);
  if (ext === '.txt') return 'txt';
  if (ext === '.epub') return 'epub';
  return null;
}

export function getMimeType(filePath: string): string {
  switch (getExtension(filePath)) {
    case '.webp':
      return 'image/webp';
    case '.png':
      return 'image/png';
    case '.avif':
      return 'image/avif';
    case '.gif':
      return 'image/gif';
    case '.bmp':
      return 'image/bmp';
    default:
      return 'image/jpeg';
  }
}
