package io.github.stripflow.app;

import org.json.JSONObject;

import java.io.File;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class ComicCache {
    public static final class ChapterSlot {
        public final String id;
        public final String name;
        public final File sourceFile;
        public final int subChapterIndex;
        public final boolean multiChapterPart;

        public ChapterSlot(String id, String name, File sourceFile, int subChapterIndex, boolean multiChapterPart) {
            this.id = id;
            this.name = name;
            this.sourceFile = sourceFile;
            this.subChapterIndex = subChapterIndex;
            this.multiChapterPart = multiChapterPart;
        }
    }

    public static final class MergedPlan {
        public final String signature;
        public final List<ChapterSlot> slots;

        public MergedPlan(String signature, List<ChapterSlot> slots) {
            this.signature = signature;
            this.slots = slots;
        }
    }

    public static final class FolderSlot {
        public final String id;
        public final String name;
        public final File dir;
        public final boolean directOnly;

        public FolderSlot(String id, String name, File dir, boolean directOnly) {
            this.id = id;
            this.name = name;
            this.dir = dir;
            this.directOnly = directOnly;
        }
    }

    public static final class FolderPlan {
        public final long lastModified;
        public final List<FolderSlot> slots;

        public FolderPlan(long lastModified, List<FolderSlot> slots) {
            this.lastModified = lastModified;
            this.slots = slots;
        }
    }

    private static final Map<String, MergedPlan> MERGED_PLANS = new LinkedHashMap<String, MergedPlan>(6, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, MergedPlan> eldest) {
            return size() > 6;
        }
    };

    private static final Map<String, FolderPlan> FOLDER_PLANS = new LinkedHashMap<String, FolderPlan>(6, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, FolderPlan> eldest) {
            return size() > 6;
        }
    };

    private static final Map<String, String> CHAPTER_JSON_CACHE = new LinkedHashMap<String, String>(24, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, String> eldest) {
            return size() > 24;
        }
    };

    private ComicCache() {}

    public static synchronized MergedPlan getMergedPlan(String bookId, String signature) {
        MergedPlan plan = MERGED_PLANS.get(bookId);
        if (plan != null && plan.signature.equals(signature)) {
            return plan;
        }
        return null;
    }

    public static synchronized void putMergedPlan(String bookId, MergedPlan plan) {
        MERGED_PLANS.put(bookId, plan);
    }

    public static synchronized FolderPlan getFolderPlan(File dir) {
        FolderPlan plan = FOLDER_PLANS.get(dir.getAbsolutePath());
        if (plan != null && plan.lastModified == dir.lastModified()) {
            return plan;
        }
        return null;
    }

    public static synchronized void putFolderPlan(File dir, FolderPlan plan) {
        FOLDER_PLANS.put(dir.getAbsolutePath(), plan);
    }

    public static synchronized JSONObject getChapter(String bookId, int chapterIndex) {
        String raw = CHAPTER_JSON_CACHE.get(bookId + ":" + chapterIndex);
        if (raw == null) return null;
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return null;
        }
    }

    public static synchronized void putChapter(String bookId, int chapterIndex, JSONObject chapter) {
        if (chapter == null) return;
        CHAPTER_JSON_CACHE.put(bookId + ":" + chapterIndex, chapter.toString());
    }

    public static synchronized void evictBook(String bookId) {
        if (bookId == null) return;
        MERGED_PLANS.remove(bookId);
        String prefix = bookId + ":";
        CHAPTER_JSON_CACHE.entrySet().removeIf(e -> e.getKey().startsWith(prefix));
    }

    public static synchronized void clear() {
        MERGED_PLANS.clear();
        FOLDER_PLANS.clear();
        CHAPTER_JSON_CACHE.clear();
    }
}
