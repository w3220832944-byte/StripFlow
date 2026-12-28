package io.github.stripflow.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import android.view.View;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "StripFlow")
public class StripFlowPlugin extends Plugin {
    private StoreManager store;
    private final ExecutorService bg = Executors.newCachedThreadPool();
    private final AutoScanner scanner = new AutoScanner();
    private boolean isFullscreen = false;

    @Override
    public void load() {
        LocalMediaServer.getInstance().ensureStarted();
        store = new StoreManager(getContext());
    }

    @PluginMethod
    public void getSnapshot(PluginCall call) {
        call.resolve(toJSObject(store.getSnapshot()));
    }

    @PluginMethod
    public void importPaths(PluginCall call) {
        JSArray paths = call.getArray("paths");
        bg.execute(() -> {
            try {
                if (paths != null) {
                    for (int i = 0; i < paths.length(); i++) {
                        String p = paths.optString(i, "");
                        if (p.isEmpty()) continue;
                        try {
                            JSONObject summary = ComicParser.parseTarget(new File(p), false);
                            store.upsertBook(summary);
                        } catch (Exception ignored) {}
                    }
                }
                JSObject res = new JSObject();
                res.put("snapshot", toJSObject(store.getSnapshot()));
                call.resolve(res);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void removeBook(PluginCall call) {
        String bookId = call.getString("bookId", "");
        store.removeBook(bookId);
        ComicCache.evictBook(bookId);
        call.resolve(toJSObject(store.getSnapshot()));
    }

    @PluginMethod
    public void renameBook(PluginCall call) {
        String bookId = call.getString("bookId", "");
        String title = call.getString("title", "");
        store.renameBook(bookId, title);
        call.resolve(toJSObject(store.getSnapshot()));
    }

    @PluginMethod
    public void togglePinBook(PluginCall call) {
        String bookId = call.getString("bookId", "");
        store.togglePinBook(bookId);
        call.resolve(toJSObject(store.getSnapshot()));
    }

    @PluginMethod
    public void mergeBooks(PluginCall call) {
        JSArray idsArr = call.getArray("bookIds");
        String title = call.getString("title", "合并漫画");
        List<String> ids = new ArrayList<>();
        if (idsArr != null) {
            for (int i = 0; i < idsArr.length(); i++) {
                String id = idsArr.optString(i, "");
                if (!id.isEmpty()) ids.add(id);
            }
        }
        store.mergeBooks(ids, title);
        call.resolve(toJSObject(store.getSnapshot()));
    }

    @PluginMethod
    public void previewBookPages(PluginCall call) {
        String bookId = call.getString("bookId", "");
        int limit = call.getInt("limit", 4);
        bg.execute(() -> {
            try {
                JSONObject summary = store.findBookById(bookId);
                if (summary == null) {
                    call.reject("Book not found");
                    return;
                }
                String path = summary.optString("sourcePath", "");
                JSONArray mp = summary.optJSONArray("mergedPaths");
                if (mp != null && mp.length() > 0) path = mp.optString(0, path);
                JSONObject detail = ComicParser.parseTarget(new File(path), true);
                JSArray urls = new JSArray();
                JSONArray chs = detail.optJSONArray("chapters");
                if (chs != null) {
                    outer:
                    for (int i = 0; i < chs.length(); i++) {
                        JSONArray pages = chs.getJSONObject(i).optJSONArray("pages");
                        if (pages == null) continue;
                        for (int j = 0; j < pages.length(); j++) {
                            urls.put(pages.getJSONObject(j).optString("url", ""));
                            if (urls.length() >= limit) break outer;
                        }
                    }
                }
                JSObject res = new JSObject();
                res.put("urls", urls);
                call.resolve(res);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void openBook(PluginCall call) {
        String bookId = call.getString("bookId", "");
        bg.execute(() -> {
            try {
                JSONObject summary = store.findBookById(bookId);
                if (summary == null) {
                    call.reject("Book not found");
                    return;
                }
                JSONArray mergedPaths = summary.optJSONArray("mergedPaths");
                if (mergedPaths != null && mergedPaths.length() > 0) {
                    int savedCh = store.getSavedChapterIndex(bookId);
                    ComicCache.MergedPlan plan = getOrBuildMergedPlan(bookId, summary, mergedPaths);
                    int total = plan.slots.size();
                    if (total == 0) {
                        call.reject("合并的漫画源文件均已失效");
                        return;
                    }
                    int center = Math.max(0, Math.min(total - 1, savedCh));
                    JSONArray allChapters = new JSONArray();
                    String coverUrl = summary.isNull("coverUrl") ? null : summary.optString("coverUrl", null);
                    for (int i = 0; i < total; i++) {
                        ComicCache.ChapterSlot slot = plan.slots.get(i);
                        if (i >= center - 1 && i <= center + 1) {
                            JSONObject ch = loadMergedSlot(bookId, i, slot);
                            allChapters.put(ch);
                        } else {
                            JSONObject cached = ComicCache.getChapter(bookId, i);
                            allChapters.put(cached != null ? cached : ComicParser.buildSkeletonChapter(slot.id, slot.name));
                        }
                    }
                    JSONObject mergedDetail = new JSONObject();
                    mergedDetail.put("id", bookId);
                    mergedDetail.put("kind", "comic");
                    mergedDetail.put("title", summary.optString("title", "合并漫画"));
                    mergedDetail.put("sourcePath", summary.optString("sourcePath", ""));
                    mergedDetail.put("sourceType", "merged");
                    mergedDetail.put("mergedPaths", mergedPaths);
                    mergedDetail.put("coverUrl", coverUrl != null ? coverUrl : JSONObject.NULL);
                    mergedDetail.put("chapterCount", allChapters.length());
                    mergedDetail.put("addedAt", summary.optLong("addedAt", System.currentTimeMillis()));
                    mergedDetail.put("chapters", allChapters);
                    call.resolve(toJSObject(mergedDetail));
                    return;
                }

                File f = new File(summary.getString("sourcePath"));
                if (!f.exists()) {
                    call.reject("文件不存在或已被移动: " + f.getName());
                    return;
                }
                int savedCh = store.getSavedChapterIndex(bookId);
                JSONObject detail = ComicParser.parseTarget(f, true, savedCh);
                detail.put("id", bookId);
                String storedTitle = summary.optString("title", "");
                if (!storedTitle.isEmpty()) detail.put("title", storedTitle);
                call.resolve(toJSObject(detail));
            } catch (Exception e) {
                call.reject("无法打开: " + e.getMessage());
            }
        });
    }

    private ComicCache.MergedPlan getOrBuildMergedPlan(String bookId, JSONObject summary, JSONArray mergedPaths) {
        String sig = mergedPaths.toString() + ":" + summary.optInt("chapterCount", 0);
        ComicCache.MergedPlan cached = ComicCache.getMergedPlan(bookId, sig);
        if (cached != null) return cached;

        List<ComicCache.ChapterSlot> slots = new ArrayList<>();
        int expectedChapters = summary.optInt("chapterCount", 0);
        boolean oneToOneFastPath = expectedChapters == mergedPaths.length();

        if (oneToOneFastPath) {
            // O(1) disk I/O: every merged path corresponds to exactly 1 chapter
            for (int i = 0; i < mergedPaths.length(); i++) {
                String p = mergedPaths.optString(i, "");
                if (p.isEmpty()) continue;
                File part = new File(p);
                String rawName = part.getName();
                String partTitle = NaturalSort.isZipArchive(rawName) ? NaturalSort.stripExt(rawName) : rawName;
                String slotId = "m-" + i + "-0-" + NaturalSort.sha1Id(p);
                slots.add(new ComicCache.ChapterSlot(slotId, partTitle, part, 0, false));
            }
        } else {
            // Some merged parts have multiple sub-chapters: inspect lightweight metadata only
            for (int i = 0; i < mergedPaths.length(); i++) {
                String p = mergedPaths.optString(i, "");
                if (p.isEmpty()) continue;
                File part = new File(p);
                if (!part.exists()) continue;
                String rawName = part.getName();
                String partTitle = NaturalSort.isZipArchive(rawName) ? NaturalSort.stripExt(rawName) : rawName;
                try {
                    if (part.isDirectory()) {
                        ComicCache.FolderPlan fp = ComicParser.buildFolderPlan(part);
                        if (fp.slots.size() <= 1) {
                            slots.add(new ComicCache.ChapterSlot("m-" + i + "-0-" + NaturalSort.sha1Id(p), partTitle, part, 0, false));
                        } else {
                            for (int j = 0; j < fp.slots.size(); j++) {
                                ComicCache.FolderSlot fs = fp.slots.get(j);
                                slots.add(new ComicCache.ChapterSlot(
                                    "m-" + i + "-" + j + "-" + fs.id,
                                    partTitle + " · " + fs.name,
                                    part,
                                    j,
                                    true
                                ));
                            }
                        }
                    } else if (NaturalSort.isZipArchive(rawName)) {
                        JSONObject meta = ComicParser.parseZip(part, false);
                        int chCount = Math.max(1, meta.optInt("chapterCount", 1));
                        if (chCount <= 1) {
                            slots.add(new ComicCache.ChapterSlot("m-" + i + "-0-" + NaturalSort.sha1Id(p), partTitle, part, 0, false));
                        } else {
                            for (int j = 0; j < chCount; j++) {
                                slots.add(new ComicCache.ChapterSlot(
                                    "m-" + i + "-" + j + "-" + NaturalSort.sha1Id(p + ":" + j),
                                    partTitle + " · 第 " + (j + 1) + " 话",
                                    part,
                                    j,
                                    true
                                ));
                            }
                        }
                    }
                } catch (Exception ignored) {}
            }
        }

        ComicCache.MergedPlan plan = new ComicCache.MergedPlan(sig, slots);
        ComicCache.putMergedPlan(bookId, plan);
        return plan;
    }

    private JSONObject loadMergedSlot(String bookId, int chapterIndex, ComicCache.ChapterSlot slot) throws Exception {
        JSONObject cached = ComicCache.getChapter(bookId, chapterIndex);
        if (cached != null) return cached;
        JSONObject ch = ComicParser.loadSinglePartChapter(
            slot.sourceFile,
            slot.id,
            slot.name,
            slot.subChapterIndex,
            slot.multiChapterPart
        );
        ComicCache.putChapter(bookId, chapterIndex, ch);
        return ch;
    }

    @PluginMethod
    public void getComicChapter(PluginCall call) {
        String bookId = call.getString("bookId", "");
        int chapterIndex = call.getInt("chapterIndex", 0);
        bg.execute(() -> {
            try {
                JSONObject cached = ComicCache.getChapter(bookId, chapterIndex);
                if (cached != null) {
                    call.resolve(toJSObject(cached));
                    return;
                }
                JSONObject summary = store.findBookById(bookId);
                if (summary == null) {
                    call.reject("Book not found");
                    return;
                }
                JSONArray mergedPaths = summary.optJSONArray("mergedPaths");
                if (mergedPaths != null && mergedPaths.length() > 0) {
                    ComicCache.MergedPlan plan = getOrBuildMergedPlan(bookId, summary, mergedPaths);
                    if (chapterIndex < 0 || chapterIndex >= plan.slots.size()) {
                        call.reject("Chapter index out of bounds");
                        return;
                    }
                    JSONObject ch = loadMergedSlot(bookId, chapterIndex, plan.slots.get(chapterIndex));
                    call.resolve(toJSObject(ch));
                    return;
                }

                File f = new File(summary.getString("sourcePath"));
                if (!f.exists()) {
                    call.reject("文件不存在或已被移动: " + f.getName());
                    return;
                }
                JSONObject ch;
                if (f.isDirectory()) {
                    ComicCache.FolderPlan fp = ComicParser.buildFolderPlan(f);
                    if (chapterIndex < 0 || chapterIndex >= fp.slots.size()) {
                        call.reject("Chapter index out of bounds");
                        return;
                    }
                    ch = ComicParser.parseFolderSlot(fp.slots.get(chapterIndex));
                } else if (NaturalSort.isZipArchive(f.getName())) {
                    ch = ComicParser.getZipChapter(f, chapterIndex);
                } else {
                    call.reject("Unsupported comic format");
                    return;
                }
                ComicCache.putChapter(bookId, chapterIndex, ch);
                call.resolve(toJSObject(ch));
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void getNovelChapter(PluginCall call) {
        String bookId = call.getString("bookId", "");
        int chapterIndex = call.getInt("chapterIndex", 0);
        bg.execute(() -> {
            try {
                JSONObject summary = store.findBookById(bookId);
                if (summary == null) {
                    call.reject("Book not found");
                    return;
                }
                File f = new File(summary.getString("sourcePath"));
                JSONObject ch = NovelParser.getChapter(f, chapterIndex);
                call.resolve(toJSObject(ch));
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void saveProgress(PluginCall call) {
        JSObject prog = call.getObject("progress");
        if (prog != null) store.saveProgress(prog);
        call.resolve();
    }

    @PluginMethod
    public void updateSettings(PluginCall call) {
        JSObject partial = call.getObject("partial");
        JSONObject updated = partial != null ? store.updateSettings(partial) : store.getSnapshot().optJSONObject("settings");
        call.resolve(toJSObject(updated));
    }

    @PluginMethod
    public void clearCache(PluginCall call) {
        LocalMediaServer.getInstance().clearZipCache();
        NovelCache.clear();
        ComicCache.clear();
        call.resolve();
    }

    @PluginMethod
    public void toggleFullscreen(PluginCall call) {
        Activity act = getActivity();
        if (act == null) {
            JSObject r = new JSObject();
            r.put("fullscreen", false);
            call.resolve(r);
            return;
        }
        act.runOnUiThread(() -> {
            isFullscreen = !isFullscreen;
            View decor = act.getWindow().getDecorView();
            if (isFullscreen) {
                decor.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                );
            } else {
                decor.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
            }
            JSObject r = new JSObject();
            r.put("fullscreen", isFullscreen);
            call.resolve(r);
        });
    }

    @PluginMethod
    public void pickFile(PluginCall call) {
        String mime = call.getString("mime", "*/*");
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        startActivityForResult(call, intent, "onFilePicked");
    }

    @ActivityCallback
    private void onFilePicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject res = new JSObject();
            res.put("snapshot", toJSObject(store.getSnapshot()));
            call.resolve(res);
            return;
        }
        Intent data = result.getData();
        List<Uri> uris = new ArrayList<>();
        if (data.getClipData() != null) {
            ClipData cd = data.getClipData();
            for (int i = 0; i < cd.getItemCount(); i++) uris.add(cd.getItemAt(i).getUri());
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }
        bg.execute(() -> {
            for (Uri u : uris) {
                try {
                    File local = UriHelper.resolveOrCopyFileUri(getContext(), u, "imported");
                    JSONObject summary = ComicParser.parseTarget(local, false);
                    store.upsertBook(summary);
                } catch (Exception ignored) {}
            }
            JSObject res = new JSObject();
            res.put("snapshot", toJSObject(store.getSnapshot()));
            call.resolve(res);
        });
    }

    @PluginMethod
    public void pickBackgroundImage(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("image/*");
        startActivityForResult(call, intent, "onBgPicked");
    }

    @ActivityCallback
    private void onBgPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject res = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            res.put("url", JSONObject.NULL);
            call.resolve(res);
            return;
        }
        Uri uri = result.getData().getData();
        bg.execute(() -> {
            try {
                File f = UriHelper.resolveOrCopyFileUri(getContext(), uri, "wallpapers");
                res.put("url", LocalMediaServer.getInstance().buildLocalUrl(f.getAbsolutePath()));
                call.resolve(res);
            } catch (Exception e) {
                res.put("url", JSONObject.NULL);
                call.resolve(res);
            }
        });
    }

    @PluginMethod
    public void pickFolder(PluginCall call) {
        if (!ensureAllFilesPermission(call)) return;
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        startActivityForResult(call, intent, "onFolderPicked");
    }

    @ActivityCallback
    private void onFolderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        boolean scanOnly = Boolean.TRUE.equals(call.getBoolean("scanOnly", false));
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            if (scanOnly) {
                JSObject r = new JSObject();
                r.put("path", JSONObject.NULL);
                call.resolve(r);
            } else {
                JSObject r = new JSObject();
                r.put("snapshot", toJSObject(store.getSnapshot()));
                call.resolve(r);
            }
            return;
        }
        String path = UriHelper.resolveTreeUriToPath(result.getData().getData());
        if (scanOnly) {
            JSObject r = new JSObject();
            r.put("path", path != null ? path : JSONObject.NULL);
            call.resolve(r);
            return;
        }
        bg.execute(() -> {
            if (path != null) {
                try {
                    JSONObject summary = ComicParser.parseTarget(new File(path), false);
                    store.upsertBook(summary);
                } catch (Exception ignored) {}
            }
            JSObject r = new JSObject();
            r.put("snapshot", toJSObject(store.getSnapshot()));
            call.resolve(r);
        });
    }

    @PluginMethod
    public void getScanQuickTargets(PluginCall call) {
        File ext = Environment.getExternalStorageDirectory();
        JSArray drives = new JSArray();
        drives.put(ext.getAbsolutePath());
        JSArray common = new JSArray();
        String[] candidates = { "Download", "Documents", "Books", "Pictures", "Comics", "漫画", "小说", "Download/WeiXin", "Download/QQ" };
        for (String rel : candidates) {
            File f = new File(ext, rel);
            if (f.isDirectory()) common.put(f.getAbsolutePath());
        }
        JSObject res = new JSObject();
        res.put("drives", drives);
        res.put("commonDirs", common);
        call.resolve(res);
    }

    @PluginMethod
    public void startAutoScan(PluginCall call) {
        if (!ensureAllFilesPermission(call)) return;
        JSArray rootArr = call.getArray("rootDirs");
        boolean incFolders = Boolean.TRUE.equals(call.getBoolean("includeComicFolders", true));
        boolean incArchives = Boolean.TRUE.equals(call.getBoolean("includeArchives", true));
        boolean incNovels = Boolean.TRUE.equals(call.getBoolean("includeNovels", true));
        int maxDepth = call.getInt("maxDepth", 7);

        List<String> roots = new ArrayList<>();
        if (rootArr != null) {
            for (int i = 0; i < rootArr.length(); i++) {
                String p = rootArr.optString(i, "");
                if (!p.isEmpty()) roots.add(p);
            }
        }
        if (roots.isEmpty()) roots.add(Environment.getExternalStorageDirectory().getAbsolutePath());

        bg.execute(() -> {
            JSONArray found = scanner.scan(roots, incFolders, incArchives, incNovels, maxDepth,
                store.getBookPaths(), (dir, scanned, count) -> {
                    JSObject ev = new JSObject();
                    ev.put("scanningDir", dir);
                    ev.put("scannedDirs", scanned);
                    ev.put("foundCount", count);
                    notifyListeners("autoScanProgress", ev);
                });
            JSObject res = new JSObject();
            res.put("items", found);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void cancelAutoScan(PluginCall call) {
        scanner.cancel();
        call.resolve();
    }

    private boolean ensureAllFilesPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && !Environment.isExternalStorageManager()) {
            try {
                Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
                i.setData(Uri.parse("package:" + getContext().getPackageName()));
                getActivity().startActivity(i);
            } catch (Exception e) {
                Intent i = new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION);
                getActivity().startActivity(i);
            }
            call.reject("请在弹出的系统设置中开启「所有文件访问权限」后，返回再试一次");
            return false;
        }
        return true;
    }

    private static JSObject toJSObject(JSONObject src) {
        try {
            return JSObject.fromJSONObject(src);
        } catch (Exception e) {
            return new JSObject();
        }
    }
}
