package io.github.stripflow.app;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

public final class AutoScanner {
    public interface ProgressListener {
        void onProgress(String dir, int scannedDirs, int foundCount);
    }

    private static final Set<String> IGNORED_DIRS = new HashSet<>(Arrays.asList(
        "android", "miui", "coloros", "heytap", "oplus", "oppo", "oneplus", "vivo", "huawei",
        "dcim", "camera", "screenshots", "screenrecords", "alarms", "ringtones", "notifications",
        "podcasts", "music", "movies", "audiobooks", "recordings", "backup", "backups",
        "cache", "temp", "tmp", "logs", "log", "thumbnails", ".thumbnails", "lost.dir",
        "tencent", "netease", "autonavi", "amap", "baidu", "alipay", "taobao", "douyin", "tiktok"
    ));

    private static final Set<String> IGNORED_TXT_NAMES = new HashSet<>(Arrays.asList(
        "readme", "license", "licence", "changelog", "notice", "authors", "credits",
        "thirdpartylicenses", "requirements", "robots", "config", "settings", "log", "debug"
    ));

    private final AtomicBoolean cancelled = new AtomicBoolean(false);
    private int scannedDirs = 0;
    private long lastEmitMs = 0;

    public void cancel() {
        cancelled.set(true);
    }

    public JSONArray scan(List<String> rootDirs, boolean includeFolders, boolean includeArchives,
                          boolean includeNovels, int maxDepth, Set<String> existingPaths,
                          ProgressListener listener) {
        cancelled.set(false);
        scannedDirs = 0;
        JSONArray results = new JSONArray();
        Set<String> seen = new HashSet<>();

        for (String root : rootDirs) {
            if (cancelled.get()) break;
            File dir = new File(root);
            if (dir.isDirectory()) {
                walk(dir, 0, maxDepth, includeFolders, includeArchives, includeNovels,
                    existingPaths, seen, results, listener);
            }
        }
        return results;
    }

    private void walk(File dir, int depth, int maxDepth, boolean includeFolders, boolean includeArchives,
                      boolean includeNovels, Set<String> existingPaths, Set<String> seen,
                      JSONArray results, ProgressListener listener) {
        if (cancelled.get() || depth > maxDepth) return;
        String lowerName = dir.getName().toLowerCase(Locale.ROOT);
        if (depth > 0 && (lowerName.startsWith(".") || IGNORED_DIRS.contains(lowerName))) return;

        File[] entries = dir.listFiles();
        if (entries == null) return;
        scannedDirs++;

        long now = System.currentTimeMillis();
        if (listener != null && (now - lastEmitMs > 180)) {
            lastEmitMs = now;
            listener.onProgress(dir.getAbsolutePath(), scannedDirs, results.length());
        }

        List<File> images = new ArrayList<>();
        List<File> subDirs = new ArrayList<>();

        for (File f : entries) {
            if (cancelled.get()) return;
            String name = f.getName();
            if (name.startsWith(".")) continue;
            if (f.isDirectory()) {
                subDirs.add(f);
            } else if (f.isFile()) {
                if (NaturalSort.isImage(name)) {
                    images.add(f);
                } else if (includeNovels && NaturalSort.isNovel(name)) {
                    checkNovel(f, existingPaths, seen, results);
                } else if (includeArchives && NaturalSort.isZipArchive(name)) {
                    checkZipComic(f, existingPaths, seen, results);
                }
            }
        }

        if (includeFolders && depth > 0 && images.size() >= 12) {
            String reason = classifyComicImages(images);
            if (reason != null) {
                addResult(results, seen, existingPaths, dir.getAbsolutePath(), dir.getName(),
                    "comic", "folder", reason, "high", 0);
                return;
            }
        }

        if (includeFolders && depth > 0 && subDirs.size() >= 2 && subDirs.size() <= 400) {
            int comicSubCount = 0;
            for (int i = 0; i < Math.min(subDirs.size(), 8); i++) {
                if (isQuickComicChapterDir(subDirs.get(i))) comicSubCount++;
            }
            if (comicSubCount >= 2) {
                boolean allSubsInShelf = areSubDirsInShelf(subDirs, existingPaths);
                addResult(results, seen, existingPaths, dir.getAbsolutePath(), dir.getName(),
                    "comic", "folder", "多话漫画目录 · 约 " + subDirs.size() + " 话", "high", 0,
                    allSubsInShelf);
                return;
            }
        }

        for (File sub : subDirs) {
            if (cancelled.get()) return;
            walk(sub, depth + 1, maxDepth, includeFolders, includeArchives, includeNovels,
                existingPaths, seen, results, listener);
        }
    }

    private boolean isQuickComicChapterDir(File sub) {
        File[] files = sub.listFiles();
        if (files == null) return false;
        List<File> imgs = new ArrayList<>();
        for (File f : files) {
            if (f.isFile() && NaturalSort.isImage(f.getName())) imgs.add(f);
        }
        return imgs.size() >= 6 && classifyComicImages(imgs) != null;
    }

    private String classifyComicImages(List<File> imgs) {
        int sampleCount = Math.min(imgs.size(), 6);
        Map<Integer, Integer> widthBuckets = new HashMap<>();
        int tallCount = 0;
        int valid = 0;
        int maxW = 0;
        for (int i = 0; i < sampleCount; i++) {
            int[] d = ComicParser.readFileDims(imgs.get(i));
            if (d[0] < 380 || d[1] < 380) continue;
            valid++;
            if (d[0] > maxW) maxW = d[0];
            int bucket = (d[0] / 20) * 20;
            widthBuckets.put(bucket, widthBuckets.getOrDefault(bucket, 0) + 1);
            if ((double) d[1] / d[0] >= 1.25) tallCount++;
        }
        if (valid < 3) return null;
        int topBucket = 0;
        for (int c : widthBuckets.values()) if (c > topBucket) topBucket = c;
        boolean consistentWidth = topBucket >= Math.ceil(valid * 0.65);
        boolean verticalRatio = tallCount >= Math.ceil(valid * 0.6);
        if (!consistentWidth && !verticalRatio) return null;
        return "单话漫画 · " + imgs.size() + " 页 (宽 " + maxW + "px)";
    }

    private void checkZipComic(File zipFile, Set<String> existingPaths, Set<String> seen, JSONArray results) {
        long size = zipFile.length();
        if (size < 300 * 1024L) return; // < 300KB unlikely to be a comic archive
        try (ZipFile zf = new ZipFile(zipFile)) {
            int total = 0, imgCount = 0;
            String firstImg = null;
            Enumeration<? extends ZipEntry> en = zf.entries();
            while (en.hasMoreElements()) {
                ZipEntry e = en.nextElement();
                if (e.isDirectory() || e.getName().contains("__MACOSX/")) continue;
                total++;
                if (NaturalSort.isImage(e.getName())) {
                    imgCount++;
                    if (firstImg == null) firstImg = e.getName();
                }
            }
            if (imgCount < 8 || total == 0) return;
            if ((double) imgCount / total < 0.65) return;
            int w = ComicParser.readZipImageWidth(zf, firstImg);
            if (w > 0 && w < 380) return;
            String mb = String.format(Locale.ROOT, "%.1f MB", size / (1024.0 * 1024.0));
            addResult(results, seen, existingPaths, zipFile.getAbsolutePath(), NaturalSort.stripExt(zipFile.getName()),
                "comic", "zip", "漫画压缩包 · " + imgCount + " 页 · " + mb, "high", size);
        } catch (Exception ignored) {}
    }

    private void checkNovel(File file, Set<String> existingPaths, Set<String> seen, JSONArray results) {
        long size = file.length();
        String ext = NaturalSort.extOf(file.getName());
        String base = NaturalSort.stripExt(file.getName());
        String mb = String.format(Locale.ROOT, "%.2f MB", size / (1024.0 * 1024.0));

        if ("epub".equals(ext)) {
            if (size < 4 * 1024L) return;
            addResult(results, seen, existingPaths, file.getAbsolutePath(), base,
                "novel", "epub", "EPUB 电子书 · " + mb, "high", size);
            return;
        }
        if (size < 15 * 1024L) return;
        if (IGNORED_TXT_NAMES.contains(base.toLowerCase(Locale.ROOT))) return;
        if (!looksLikeNovelTxt(file)) return;
        addResult(results, seen, existingPaths, file.getAbsolutePath(), base,
            "novel", "txt", "TXT 小说 · " + mb, "high", size);
    }

    private boolean looksLikeNovelTxt(File file) {
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] buf = new byte[12288];
            int n = fis.read(buf);
            if (n <= 0) return false;
            byte[] slice = n == buf.length ? buf : Arrays.copyOf(buf, n);
            String sample = NovelParser.decodeTextSmart(slice);
            int cjk = 0, punct = 0, codeChars = 0;
            for (int i = 0; i < sample.length(); i++) {
                char c = sample.charAt(i);
                if (c >= 0x4E00 && c <= 0x9FFF) cjk++;
                else if (c == '。' || c == '，' || c == '“' || c == '”' || c == '？' || c == '！') punct++;
                else if (c == '{' || c == '}' || c == ';' || c == '=' || c == '<' || c == '>') codeChars++;
            }
            if (codeChars > sample.length() * 0.04) return false;
            if (cjk >= 120 && punct >= 8) return true;
            // English prose fallback
            int spaces = 0;
            for (int i = 0; i < sample.length(); i++) if (sample.charAt(i) == ' ') spaces++;
            return spaces > 150 && codeChars < 15;
        } catch (Exception e) {
            return false;
        }
    }

    private static String normalizePath(String p) {
        if (p == null) return "";
        String t = p.trim();
        while (t.length() > 1 && t.endsWith("/")) {
            t = t.substring(0, t.length() - 1);
        }
        return t;
    }

    private static boolean isPathInShelf(String path, Set<String> existingPaths) {
        String norm = normalizePath(path);
        if (norm.isEmpty() || existingPaths == null || existingPaths.isEmpty()) return false;
        if (existingPaths.contains(norm)) return true;
        for (String ep : existingPaths) {
            if (ep != null && !ep.isEmpty() && norm.startsWith(ep + "/")) {
                return true;
            }
        }
        return false;
    }

    private static boolean areSubDirsInShelf(List<File> subDirs, Set<String> existingPaths) {
        if (subDirs.isEmpty() || existingPaths == null || existingPaths.isEmpty()) return false;
        int matched = 0;
        for (File sub : subDirs) {
            if (isPathInShelf(sub.getAbsolutePath(), existingPaths)) {
                matched++;
            }
        }
        return matched > 0 && matched >= Math.ceil(subDirs.size() * 0.9);
    }

    private void addResult(JSONArray results, Set<String> seen, Set<String> existingPaths,
                           String path, String title, String kind, String sourceType,
                           String reason, String confidence, long sizeBytes) {
        addResult(results, seen, existingPaths, path, title, kind, sourceType, reason, confidence, sizeBytes, false);
    }

    private void addResult(JSONArray results, Set<String> seen, Set<String> existingPaths,
                           String path, String title, String kind, String sourceType,
                           String reason, String confidence, long sizeBytes, boolean forceInShelf) {
        if (!seen.add(path)) return;
        try {
            JSONObject item = new JSONObject();
            item.put("path", path);
            item.put("title", title);
            item.put("kind", kind);
            item.put("sourceType", sourceType);
            item.put("reason", reason);
            item.put("confidence", confidence);
            if (sizeBytes > 0) item.put("sizeBytes", sizeBytes);
            item.put("alreadyInShelf", forceInShelf || isPathInShelf(path, existingPaths));
            results.put(item);
        } catch (Exception ignored) {}
    }
}
