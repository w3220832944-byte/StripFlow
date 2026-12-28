package io.github.stripflow.app;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;

public final class StoreManager {
    private final File storeFile;
    private JSONObject data;

    public StoreManager(Context context) {
        this.storeFile = new File(context.getFilesDir(), "stripflow-store.json");
        load();
    }

    private synchronized void load() {
        try {
            if (storeFile.isFile()) {
                byte[] buf = new byte[(int) storeFile.length()];
                try (FileInputStream fis = new FileInputStream(storeFile)) {
                    int off = 0;
                    while (off < buf.length) {
                        int n = fis.read(buf, off, buf.length - off);
                        if (n < 0) break;
                        off += n;
                    }
                }
                data = new JSONObject(new String(buf, StandardCharsets.UTF_8));
            }
        } catch (Exception ignored) {
            data = null;
        }
        if (data == null) {
            data = createDefaultStore();
            save();
        }
        ensureDefaults();
    }

    private JSONObject createDefaultStore() {
        JSONObject root = new JSONObject();
        try {
            root.put("libraries", new JSONArray());
            root.put("books", new JSONArray());
            root.put("progressMap", new JSONObject());
            root.put("settings", defaultSettings());
        } catch (Exception ignored) {}
        return root;
    }

    private JSONObject defaultSettings() {
        JSONObject s = new JSONObject();
        try {
            s.put("defaultWidthMode", "fit");
            s.put("unifiedWidthPx", 720);
            s.put("imageGapPx", 0);
            s.put("preloadDistancePx", 1600);
            s.put("maxMountedChapters", 3);
            s.put("backgroundColor", "#0e0e11");
            s.put("autoScrollSpeed", 120);
            s.put("theme", "dark");
            s.put("customBgUrl", JSONObject.NULL);
            s.put("customBgOpacity", 0.35);
            s.put("customBgBlur", 6);
            s.put("novelFontSize", 19);
            s.put("novelLineHeight", 1.9);
            s.put("novelMaxWidthPx", 780);
            s.put("novelFontFamily", "sans");
            s.put("novelReadingMode", "paginated");
            s.put("novelPageAnim", "cover");
            s.put("novelPaperTheme", "parchment");
            s.put("novelBrightness", 1.0);
            s.put("novelEyeCare", false);
            s.put("scanHideInShelf", false);
            s.put("scanHideBlacklisted", true);
            s.put("scanBlacklist", new JSONArray());
        } catch (Exception ignored) {}
        return s;
    }

    private void ensureDefaults() {
        try {
            if (!data.has("libraries")) data.put("libraries", new JSONArray());
            if (!data.has("books")) data.put("books", new JSONArray());
            if (!data.has("progressMap")) data.put("progressMap", new JSONObject());
            JSONObject def = defaultSettings();
            JSONObject cur = data.optJSONObject("settings");
            if (cur == null) {
                data.put("settings", def);
            } else {
                Iterator<String> it = def.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    if (!cur.has(k)) cur.put(k, def.get(k));
                }
            }
        } catch (Exception ignored) {}
    }

    private synchronized void save() {
        try {
            File tmp = new File(storeFile.getAbsolutePath() + ".tmp");
            try (FileOutputStream fos = new FileOutputStream(tmp)) {
                fos.write(data.toString().getBytes(StandardCharsets.UTF_8));
                fos.getFD().sync();
            }
            if (storeFile.exists()) storeFile.delete();
            tmp.renameTo(storeFile);
        } catch (Exception ignored) {}
    }

    public synchronized JSONObject getSnapshot() {
        refreshServerUrls();
        try {
            return new JSONObject(data.toString());
        } catch (Exception e) {
            return data;
        }
    }

    private void refreshServerUrls() {
        LocalMediaServer server = LocalMediaServer.getInstance();
        String basePrefix = server.buildLocalUrl("").split("/local\\?")[0];
        try {
            JSONArray books = data.optJSONArray("books");
            if (books != null) {
                for (int i = 0; i < books.length(); i++) {
                    JSONObject b = books.optJSONObject(i);
                    if (b == null) continue;
                    String cover = b.optString("coverUrl", "");
                    if (cover.startsWith("http://127.0.0.1:")) {
                        int idx = cover.indexOf('/', "http://127.0.0.1:".length());
                        if (idx > 0) b.put("coverUrl", basePrefix + cover.substring(idx));
                    }
                }
            }
            JSONObject settings = data.optJSONObject("settings");
            if (settings != null) {
                String bg = settings.optString("customBgUrl", "");
                if (bg.startsWith("http://127.0.0.1:")) {
                    int idx = bg.indexOf('/', "http://127.0.0.1:".length());
                    if (idx > 0) settings.put("customBgUrl", basePrefix + bg.substring(idx));
                }
            }
        } catch (Exception ignored) {}
    }

    private static String normalizePath(String p) {
        if (p == null) return "";
        String t = p.trim();
        while (t.length() > 1 && t.endsWith("/")) {
            t = t.substring(0, t.length() - 1);
        }
        return t;
    }

    public synchronized Set<String> getBookPaths() {
        Set<String> set = new HashSet<>();
        JSONArray books = data.optJSONArray("books");
        if (books != null) {
            for (int i = 0; i < books.length(); i++) {
                JSONObject b = books.optJSONObject(i);
                if (b != null) {
                    String sp = normalizePath(b.optString("sourcePath", ""));
                    if (!sp.isEmpty()) set.add(sp);
                    JSONArray mp = b.optJSONArray("mergedPaths");
                    if (mp != null) {
                        for (int j = 0; j < mp.length(); j++) {
                            String p = normalizePath(mp.optString(j, ""));
                            if (!p.isEmpty()) set.add(p);
                        }
                    }
                }
            }
        }
        return set;
    }

    public synchronized JSONObject findBookById(String bookId) {
        JSONArray books = data.optJSONArray("books");
        if (books == null) return null;
        for (int i = 0; i < books.length(); i++) {
            JSONObject b = books.optJSONObject(i);
            if (b != null && bookId.equals(b.optString("id"))) return b;
        }
        return null;
    }

    public synchronized int getSavedChapterIndex(String bookId) {
        JSONObject pm = data.optJSONObject("progressMap");
        if (pm == null) return 0;
        JSONObject p = pm.optJSONObject(bookId);
        return p != null ? p.optInt("chapterIndex", 0) : 0;
    }

    public synchronized void upsertBook(JSONObject summary) {
        try {
            String id = summary.getString("id");
            JSONArray books = data.getJSONArray("books");
            JSONArray next = new JSONArray();
            next.put(summary);
            for (int i = 0; i < books.length(); i++) {
                JSONObject b = books.getJSONObject(i);
                if (!id.equals(b.optString("id"))) next.put(b);
            }
            data.put("books", next);
            save();
        } catch (Exception ignored) {}
    }

    public synchronized void removeBook(String bookId) {
        try {
            JSONArray books = data.getJSONArray("books");
            JSONArray next = new JSONArray();
            for (int i = 0; i < books.length(); i++) {
                JSONObject b = books.getJSONObject(i);
                if (!bookId.equals(b.optString("id"))) next.put(b);
            }
            data.put("books", next);
            JSONObject pm = data.optJSONObject("progressMap");
            if (pm != null) pm.remove(bookId);
            save();
        } catch (Exception ignored) {}
    }

    public synchronized void renameBook(String bookId, String newTitle) {
        try {
            if (newTitle == null || newTitle.trim().isEmpty()) return;
            JSONObject book = findBookById(bookId);
            if (book != null) {
                book.put("title", newTitle.trim());
                save();
            }
        } catch (Exception ignored) {}
    }

    public synchronized void togglePinBook(String bookId) {
        try {
            JSONObject book = findBookById(bookId);
            if (book != null) {
                if (book.optLong("pinnedAt", 0) > 0) {
                    book.remove("pinnedAt");
                } else {
                    book.put("pinnedAt", System.currentTimeMillis());
                }
                save();
            }
        } catch (Exception ignored) {}
    }

    public synchronized void mergeBooks(java.util.List<String> bookIds, String title) {
        try {
            if (bookIds == null || bookIds.size() < 2) return;
            JSONArray mergedPaths = new JSONArray();
            int totalChapters = 0;
            String firstCover = null;
            String firstPath = null;
            Set<String> idSet = new HashSet<>(bookIds);

            for (String bid : bookIds) {
                JSONObject b = findBookById(bid);
                if (b == null) continue;
                if (firstCover == null && !b.isNull("coverUrl")) {
                    firstCover = b.optString("coverUrl", null);
                }
                JSONArray existingMerged = b.optJSONArray("mergedPaths");
                if (existingMerged != null && existingMerged.length() > 0) {
                    for (int j = 0; j < existingMerged.length(); j++) {
                        String mp = existingMerged.optString(j, "");
                        if (!mp.isEmpty()) {
                            mergedPaths.put(mp);
                            if (firstPath == null) firstPath = mp;
                        }
                    }
                } else {
                    String sp = b.optString("sourcePath", "");
                    if (!sp.isEmpty()) {
                        mergedPaths.put(sp);
                        if (firstPath == null) firstPath = sp;
                    }
                }
                totalChapters += Math.max(1, b.optInt("chapterCount", 1));
            }
            if (mergedPaths.length() < 2 || firstPath == null) return;

            String mergedId = "merged-" + NaturalSort.sha1Id(mergedPaths.toString() + ":" + System.currentTimeMillis());
            JSONObject merged = new JSONObject();
            merged.put("id", mergedId);
            merged.put("kind", "comic");
            merged.put("title", (title != null && !title.trim().isEmpty()) ? title.trim() : "合并漫画");
            merged.put("sourcePath", firstPath);
            merged.put("sourceType", "merged");
            merged.put("mergedPaths", mergedPaths);
            merged.put("coverUrl", firstCover != null ? firstCover : JSONObject.NULL);
            merged.put("chapterCount", totalChapters);
            merged.put("addedAt", System.currentTimeMillis());

            JSONArray books = data.getJSONArray("books");
            JSONArray next = new JSONArray();
            next.put(merged);
            for (int i = 0; i < books.length(); i++) {
                JSONObject b = books.getJSONObject(i);
                if (!idSet.contains(b.optString("id"))) {
                    next.put(b);
                }
            }
            data.put("books", next);
            save();
        } catch (Exception ignored) {}
    }

    public synchronized void saveProgress(JSONObject progress) {
        try {
            String bookId = progress.getString("bookId");
            data.getJSONObject("progressMap").put(bookId, progress);
            JSONObject book = findBookById(bookId);
            if (book != null) book.put("lastReadAt", System.currentTimeMillis());
            save();
        } catch (Exception ignored) {}
    }

    public synchronized JSONObject updateSettings(JSONObject partial) {
        try {
            JSONObject cur = data.getJSONObject("settings");
            Iterator<String> it = partial.keys();
            while (it.hasNext()) {
                String k = it.next();
                cur.put(k, partial.get(k));
            }
            save();
            return new JSONObject(cur.toString());
        } catch (Exception e) {
            return data.optJSONObject("settings");
        }
    }
}
