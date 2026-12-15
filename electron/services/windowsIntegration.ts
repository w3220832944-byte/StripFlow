import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ContextMenuStatus } from '../../src/shared/types';

const execFileAsync = promisify(execFile);

const DIR_KEY = 'HKCU\\Software\\Classes\\Directory\\shell\\StripFlow';
const BG_KEY = 'HKCU\\Software\\Classes\\Directory\\Background\\shell\\StripFlow';

async function reg(args: string[]): Promise<boolean> {
  try {
    await execFileAsync('reg.exe', args, { windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

export async function getContextMenuStatus(): Promise<ContextMenuStatus> {
  if (process.platform !== 'win32') {
    return { supported: false, registered: false };
  }
  const registered = await reg(['query', DIR_KEY]);
  return { supported: true, registered };
}

export async function setContextMenuRegistered(enable: boolean): Promise<ContextMenuStatus> {
  if (process.platform !== 'win32') {
    return { supported: false, registered: false };
  }

  if (enable) {
    const exe = process.execPath;
    await reg(['add', DIR_KEY, '/ve', '/d', '使用 StripFlow 阅读', '/f']);
    await reg(['add', DIR_KEY, '/v', 'Icon', '/d', `"${exe}",0`, '/f']);
    await reg(['add', `${DIR_KEY}\\command`, '/ve', '/d', `"${exe}" "%1"`, '/f']);

    await reg(['add', BG_KEY, '/ve', '/d', '使用 StripFlow 阅读此目录', '/f']);
    await reg(['add', BG_KEY, '/v', 'Icon', '/d', `"${exe}",0`, '/f']);
    await reg(['add', `${BG_KEY}\\command`, '/ve', '/d', `"${exe}" "%V"`, '/f']);
  } else {
    await reg(['delete', DIR_KEY, '/f']);
    await reg(['delete', BG_KEY, '/f']);
  }

  return getContextMenuStatus();
}
