export function normalizeScanPath(targetPath: string): string {
  const trimmed = targetPath.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z]:[\\/]/.test(trimmed)) {
    const unified = trimmed.replace(/\//g, '\\').replace(/\\+$/, '');
    return (unified.length === 2 ? `${unified}\\` : unified).toLowerCase();
  }
  return trimmed.length > 1 ? trimmed.replace(/\/+$/, '') : trimmed;
}

export function isPathBlacklisted(targetPath: string, blacklistKeys: string[]): boolean {
  if (blacklistKeys.length === 0) return false;
  const key = normalizeScanPath(targetPath);
  if (!key) return false;
  for (const blk of blacklistKeys) {
    if (!blk) continue;
    if (key === blk) return true;
    if (key.startsWith(`${blk}/`) || key.startsWith(`${blk}\\`)) return true;
  }
  return false;
}

export function getPathBaseName(targetPath: string): string {
  const cleaned = targetPath.replace(/[\\/]+$/, '');
  const idx = Math.max(cleaned.lastIndexOf('/'), cleaned.lastIndexOf('\\'));
  return idx >= 0 ? cleaned.slice(idx + 1) : cleaned || targetPath;
}
