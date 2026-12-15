package io.github.stripflow.app;

import android.graphics.BitmapFactory;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

public final class ComicParser {
    private ComicParser() {}

    public static JSONObject parseTarget(File target, boolean includeContent) throws Exception {
        return parseTarget(target, includeContent, 0);
    }

    public static JSONObject parseTarget(File target, boolean includeContent, int initialChapterIndex) throws Exception {
        if (target.isDirectory()) {
            return parseFolder(target, includeContent);
        }
        String name = target.getName();
        if (NaturalSort.isZipArchive(name)) {
            return parseZip(target, includeContent);
        }
        String ext = NaturalSort.extOf(name);
        if ("txt".equals(ext)) {
            return NovelParser.parseTxt(target, includeContent, initialChapterIndex);
        }
        if ("epub".equals(ext)) {
            return NovelParser.parseEpub(target, includeContent, initialChapterIndex);
        }
        throw new IllegalArgumentException("Unsupported format: " + name);
    }

    public static JSONObject parseFolder(File dir, boolean includeContent) throws Exception {
        LocalMediaServer server = LocalMediaServer.getInstance();
        File[] children = dir.listFiles();
        if (children == null) throw new IllegalArgumentException("Cannot read directory");

        List<File> directImages = new ArrayList<>();
        List<File> subDirs = new ArrayList<>();
        for (File f : children) {
            if (f.getName().startsWith(".")) continue;
            if (f.isFile() && NaturalSort.isImage(f.getName())) {
                directImages.add(f);
            } else if (f.isDirectory()) {
                subDirs.add(f);
            }
        }
        directImages.sort((a, b) -> NaturalSort.COMPARATOR.compare(a.getName(), b.getName()));
        subDirs.sort((a, b) -> NaturalSort.COMPARATOR.compare(a.getName(), b.getName()));

        JSONArray chapters = new JSONArray();
        String coverUrl = null;

        if (!directImages.isEmpty()) {
            coverUrl = server.buildLocalUrl(directImages.get(0).getAbsolutePath());
            chapters.put(buildFolderChapter(dir.getName(), directImages, server, includeContent));
        }
        for (File sub : subDirs) {
            File[] subFiles = sub.listFiles();
            if (subFiles == null) continue;
            List<File> imgs = new ArrayList<>();
            for (File f : subFiles) {
                if (f.isFile() && !f.getName().startsWith(".") && NaturalSort.isImage(f.getName())) {
                    imgs.add(f);
                }
            }
            if (imgs.isEmpty()) continue;
            imgs.sort((a, b) -> NaturalSort.COMPARATOR.compare(a.getName(), b.getName()));
            if (coverUrl == null) coverUrl = server.buildLocalUrl(imgs.get(0).getAbsolutePath());
            chapters.put(buildFolderChapter(sub.getName(), imgs, server, includeContent));
        }

        if (chapters.length() == 0) {
            throw new IllegalArgumentException("No comic images found in folder");
        }

        JSONObject obj = new JSONObject();
        obj.put("id", NaturalSort.sha1Id(dir.getAbsolutePath()));
        obj.put("kind", "comic");
        obj.put("title", dir.getName());
        obj.put("sourcePath", dir.getAbsolutePath());
        obj.put("sourceType", "folder");
        obj.put("coverUrl", coverUrl != null ? coverUrl : JSONObject.NULL);
        obj.put("chapterCount", chapters.length());
        obj.put("addedAt", System.currentTimeMillis());
        if (includeContent) {
            obj.put("chapters", chapters);
        }
        return obj;
    }

    private static JSONObject buildFolderChapter(String name, List<File> imgs, LocalMediaServer server, boolean includePages) throws Exception {
        JSONObject ch = new JSONObject();
        ch.put("id", NaturalSort.sha1Id(name + ":" + imgs.size()));
        ch.put("name", name);
        ch.put("pageCount", imgs.size());
        int width = readFileWidth(imgs.get(Math.min(1, imgs.size() - 1)));
        ch.put("width", width > 0 ? width : 720);
        if (includePages) {
            JSONArray pages = new JSONArray();
            for (File img : imgs) {
                JSONObject p = new JSONObject();
                p.put("name", img.getName());
                p.put("url", server.buildLocalUrl(img.getAbsolutePath()));
                pages.put(p);
            }
            ch.put("pages", pages);
        }
        return ch;
    }

    public static JSONObject parseZip(File zipFile, boolean includeContent) throws Exception {
        LocalMediaServer server = LocalMediaServer.getInstance();
        try (ZipFile zf = new ZipFile(zipFile)) {
            List<String> imageEntries = new ArrayList<>();
            Enumeration<? extends ZipEntry> en = zf.entries();
            while (en.hasMoreElements()) {
                ZipEntry entry = en.nextElement();
                if (entry.isDirectory()) continue;
                String name = entry.getName();
                if (name.contains("__MACOSX/") || name.startsWith(".")) continue;
                if (NaturalSort.isImage(name)) {
                    imageEntries.add(name);
                }
            }
            if (imageEntries.isEmpty()) {
                throw new IllegalArgumentException("No images inside archive");
            }
            Collections.sort(imageEntries, NaturalSort.COMPARATOR);

            Map<String, List<String>> grouped = new LinkedHashMap<>();
            for (String entry : imageEntries) {
                int slash = entry.lastIndexOf('/');
                String folder = slash >= 0 ? entry.substring(0, slash) : "";
                grouped.computeIfAbsent(folder, k -> new ArrayList<>()).add(entry);
            }

            List<String> chapterKeys = new ArrayList<>(grouped.keySet());
            Collections.sort(chapterKeys, NaturalSort.COMPARATOR);

            JSONArray chapters = new JSONArray();
            String coverUrl = null;
            for (String key : chapterKeys) {
                List<String> entries = grouped.get(key);
                if (entries == null || entries.isEmpty()) continue;
                if (coverUrl == null) coverUrl = server.buildArchiveUrl(zipFile.getAbsolutePath(), entries.get(0));
                String chName = key.isEmpty() ? NaturalSort.stripExt(zipFile.getName()) : key.substring(key.lastIndexOf('/') + 1);
                JSONObject ch = new JSONObject();
                ch.put("id", NaturalSort.sha1Id(zipFile.getAbsolutePath() + ":" + key));
                ch.put("name", chName);
                ch.put("pageCount", entries.size());
                int w = readZipImageWidth(zf, entries.get(Math.min(1, entries.size() - 1)));
                ch.put("width", w > 0 ? w : 720);
                if (includeContent) {
                    JSONArray pages = new JSONArray();
                    for (String e : entries) {
                        JSONObject p = new JSONObject();
                        int s = e.lastIndexOf('/');
                        p.put("name", s >= 0 ? e.substring(s + 1) : e);
                        p.put("url", server.buildArchiveUrl(zipFile.getAbsolutePath(), e));
                        pages.put(p);
                    }
                    ch.put("pages", pages);
                }
                chapters.put(ch);
            }

            JSONObject obj = new JSONObject();
            obj.put("id", NaturalSort.sha1Id(zipFile.getAbsolutePath()));
            obj.put("kind", "comic");
            obj.put("title", NaturalSort.stripExt(zipFile.getName()));
            obj.put("sourcePath", zipFile.getAbsolutePath());
            obj.put("sourceType", "zip");
            obj.put("coverUrl", coverUrl != null ? coverUrl : JSONObject.NULL);
            obj.put("chapterCount", chapters.length());
            obj.put("addedAt", System.currentTimeMillis());
            if (includeContent) {
                obj.put("chapters", chapters);
            }
            return obj;
        }
    }

    public static int readFileWidth(File f) {
        try {
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(f.getAbsolutePath(), opts);
            return opts.outWidth;
        } catch (Exception e) {
            return 0;
        }
    }

    public static int[] readFileDims(File f) {
        try {
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(f.getAbsolutePath(), opts);
            return new int[]{ opts.outWidth, opts.outHeight };
        } catch (Exception e) {
            return new int[]{ 0, 0 };
        }
    }

    public static int readZipImageWidth(ZipFile zf, String entryName) {
        try {
            ZipEntry entry = zf.getEntry(entryName);
            if (entry == null) return 0;
            try (InputStream in = zf.getInputStream(entry)) {
                BitmapFactory.Options opts = new BitmapFactory.Options();
                opts.inJustDecodeBounds = true;
                BitmapFactory.decodeStream(in, null, opts);
                return opts.outWidth;
            }
        } catch (Exception e) {
            return 0;
        }
    }
}
