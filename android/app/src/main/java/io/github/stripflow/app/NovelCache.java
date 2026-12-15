package io.github.stripflow.app;

import java.io.File;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class NovelCache {
    public static final class ParsedTxt {
        public final long lastModified;
        public final List<String> titles;
        public final List<List<String>> bodies;

        public ParsedTxt(long lastModified, List<String> titles, List<List<String>> bodies) {
            this.lastModified = lastModified;
            this.titles = titles;
            this.bodies = bodies;
        }
    }

    public static final class ParsedEpub {
        public final long lastModified;
        public final String title;
        public final String author;
        public final String coverUrl;
        public final List<String> spineEntries;
        public final List<String> chapterTitles;

        public ParsedEpub(long lastModified, String title, String author, String coverUrl,
                          List<String> spineEntries, List<String> chapterTitles) {
            this.lastModified = lastModified;
            this.title = title;
            this.author = author;
            this.coverUrl = coverUrl;
            this.spineEntries = spineEntries;
            this.chapterTitles = chapterTitles;
        }
    }

    private static final Map<String, ParsedTxt> TXT_CACHE = new LinkedHashMap<String, ParsedTxt>(4, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, ParsedTxt> eldest) {
            return size() > 3;
        }
    };

    private static final Map<String, ParsedEpub> EPUB_CACHE = new LinkedHashMap<String, ParsedEpub>(4, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, ParsedEpub> eldest) {
            return size() > 3;
        }
    };

    private NovelCache() {}

    public static synchronized ParsedTxt getTxt(File file) {
        ParsedTxt cached = TXT_CACHE.get(file.getAbsolutePath());
        if (cached != null && cached.lastModified == file.lastModified()) {
            return cached;
        }
        return null;
    }

    public static synchronized void putTxt(File file, ParsedTxt parsed) {
        TXT_CACHE.put(file.getAbsolutePath(), parsed);
    }

    public static synchronized ParsedEpub getEpub(File file) {
        ParsedEpub cached = EPUB_CACHE.get(file.getAbsolutePath());
        if (cached != null && cached.lastModified == file.lastModified()) {
            return cached;
        }
        return null;
    }

    public static synchronized void putEpub(File file, ParsedEpub parsed) {
        EPUB_CACHE.put(file.getAbsolutePath(), parsed);
    }

    public static synchronized void clear() {
        TXT_CACHE.clear();
        EPUB_CACHE.clear();
    }
}
