import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import AdmZip from 'adm-zip';
import { createExtractorFromFile } from 'node-unrar-js';
import { path7za } from '7zip-bin';
import { isImageFile, naturalCompare } from '../utils/naturalSort';
import { parseImageDimensions } from '../utils/imageSize';

const execFileAsync = promisify(execFile);

const CACHE_ROOT = path.join(os.tmpdir(), 'stripflow-archive-cache');
const zipCache = new Map<string, AdmZip>();
const extracted7zDirs = new Map<string, Promise<string>>();

function get7zaBinary(): string {
  return path7za.replace('app.asar', 'app.asar.unpacked');
}

function hashPath(p: string): string {
  return crypto.createHash('sha1').update(p).digest('hex').slice(0, 16);
}

function getZip(archivePath: string): AdmZip {
  let zip = zipCache.get(archivePath);
  if (!zip) {
    if (zipCache.size > 12) {
      const oldest = zipCache.keys().next().value;
      if (oldest) zipCache.delete(oldest);
    }
    zip = new AdmZip(archivePath);
    zipCache.set(archivePath, zip);
  }
  return zip;
}

export async function listArchiveImages(
  archivePath: string,
  type: 'zip' | 'rar' | '7z'
): Promise<string[]> {
  if (type === 'zip') {
    const zip = getZip(archivePath);
    return zip
      .getEntries()
      .filter((e) => !e.isDirectory && isImageFile(e.entryName))
      .map((e) => e.entryName)
      .sort(naturalCompare);
  }

  if (type === 'rar') {
    const extractor = await createExtractorFromFile({ filepath: archivePath });
    const list = extractor.getFileList();
    const names: string[] = [];
    for (const header of list.fileHeaders) {
      if (!header.flags.directory && isImageFile(header.name)) {
        names.push(header.name);
      }
    }
    return names.sort(naturalCompare);
  }

  // 7z: use `7za l -slt` to parse Path entries reliably
  const { stdout } = await execFileAsync(get7zaBinary(), ['l', '-slt', archivePath], {
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
  });

  const names: string[] = [];
  let currentPath: string | null = null;
  let isFolder = false;

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '') {
      if (currentPath && !isFolder && isImageFile(currentPath)) {
        names.push(currentPath.replace(/\\/g, '/'));
      }
      currentPath = null;
      isFolder = false;
    } else if (line.startsWith('Path = ')) {
      currentPath = line.slice(7);
    } else if (line.startsWith('Folder = +')) {
      isFolder = true;
    }
  }
  if (currentPath && !isFolder && isImageFile(currentPath)) {
    names.push(currentPath.replace(/\\/g, '/'));
  }
  return names.sort(naturalCompare);
}

async function ensure7zExtracted(archivePath: string): Promise<string> {
  let promise = extracted7zDirs.get(archivePath);
  if (!promise) {
    const targetDir = path.join(CACHE_ROOT, hashPath(archivePath));
    promise = (async () => {
      await fs.mkdir(targetDir, { recursive: true });
      await execFileAsync(get7zaBinary(), ['x', '-y', `-o${targetDir}`, archivePath], {
        maxBuffer: 32 * 1024 * 1024,
        windowsHide: true,
      });
      return targetDir;
    })();
    extracted7zDirs.set(archivePath, promise);
  }
  return promise;
}

export async function readArchiveImage(
  archivePath: string,
  type: 'zip' | 'rar' | '7z',
  entryName: string
): Promise<Buffer> {
  if (type === 'zip') {
    const zip = getZip(archivePath);
    const entry = zip.getEntry(entryName);
    if (!entry) throw new Error(`Entry not found in zip: ${entryName}`);
    return entry.getData();
  }

  if (type === 'rar') {
    const extractor = await createExtractorFromFile({ filepath: archivePath });
    const extracted = extractor.extract({ files: [entryName] });
    for (const file of extracted.files) {
      if (file.extraction) {
        return Buffer.from(file.extraction);
      }
    }
    throw new Error(`Entry not found in rar: ${entryName}`);
  }

  // 7z: extract archive to temp cache once for fast random access (handles solid 7z cleanly)
  const dir = await ensure7zExtracted(archivePath);
  const resolved = path.join(dir, entryName);
  return fs.readFile(resolved);
}

export async function clearArchiveCache(): Promise<void> {
  zipCache.clear();
  extracted7zDirs.clear();
  await fs.rm(CACHE_ROOT, { recursive: true, force: true }).catch(() => {});
}

/**
 * Fast heuristic check for generic .zip archives:
 * ensures images are >= 70% of all files and sampled images are >= minWidth px wide
 * (filters out emoji packs, UI icon bundles, and software/extension zips).
 */
export function inspectZipForComic(
  archivePath: string,
  minImages = 12,
  minWidth = 380
): { ok: boolean; imageCount: number } {
  try {
    const zip = new AdmZip(archivePath);
    const fileEntries = zip.getEntries().filter((e) => !e.isDirectory);
    if (fileEntries.length < minImages) return { ok: false, imageCount: 0 };

    const imgEntries = fileEntries.filter((e) => isImageFile(e.entryName));
    if (imgEntries.length < minImages) return { ok: false, imageCount: imgEntries.length };
    if (imgEntries.length / fileEntries.length < 0.7) {
      return { ok: false, imageCount: imgEntries.length };
    }

    const step = Math.max(1, Math.floor(imgEntries.length / 4));
    let validWidthHits = 0;
    let sampled = 0;
    for (let i = 0; i < imgEntries.length && sampled < 4; i += step) {
      const dim = parseImageDimensions(imgEntries[i].getData());
      if (dim) {
        sampled++;
        if (dim.width >= minWidth) validWidthHits++;
      }
    }
    if (sampled === 0 || validWidthHits < Math.ceil(sampled * 0.5)) {
      return { ok: false, imageCount: imgEntries.length };
    }
    return { ok: true, imageCount: imgEntries.length };
  } catch {
    return { ok: false, imageCount: 0 };
  }
}
