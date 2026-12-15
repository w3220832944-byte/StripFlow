import fs from 'node:fs/promises';
import { protocol } from 'electron';
import { getMimeType } from '../utils/naturalSort';
import { readArchiveImage } from './archiveService';

export function registerComicProtocolSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'comic',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        bypassCSP: true,
        stream: true,
      },
    },
  ]);
}

export function registerComicProtocolHandler(): void {
  protocol.handle('comic', async (request) => {
    try {
      const url = new URL(request.url);
      if (url.hostname === 'local') {
        const filePath = url.searchParams.get('p');
        if (!filePath) return new Response('Missing path', { status: 400 });
        const data = await fs.readFile(filePath);
        return new Response(new Uint8Array(data), {
          status: 200,
          headers: {
            'Content-Type': getMimeType(filePath),
            'Cache-Control': 'public, max-age=3600',
          },
        });
      }

      if (url.hostname === 'archive') {
        const archivePath = url.searchParams.get('a');
        const archiveType = url.searchParams.get('t') as 'zip' | 'rar' | '7z' | null;
        const entryName = url.searchParams.get('e');
        if (!archivePath || !archiveType || !entryName) {
          return new Response('Missing archive parameters', { status: 400 });
        }
        const data = await readArchiveImage(archivePath, archiveType, entryName);
        return new Response(new Uint8Array(data), {
          status: 200,
          headers: {
            'Content-Type': getMimeType(entryName),
            'Cache-Control': 'public, max-age=3600',
          },
        });
      }

      return new Response('Unknown comic host', { status: 404 });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load image';
      return new Response(message, { status: 404 });
    }
  });
}
