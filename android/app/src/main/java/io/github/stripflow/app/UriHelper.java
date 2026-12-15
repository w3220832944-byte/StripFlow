package io.github.stripflow.app;

import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;

public final class UriHelper {
    private UriHelper() {}

    public static String resolveTreeUriToPath(Uri treeUri) {
        if (treeUri == null) return null;
        try {
            String docId = DocumentsContract.getTreeDocumentId(treeUri);
            if (docId == null) return null;
            String[] split = docId.split(":", 2);
            String type = split[0];
            String rel = split.length > 1 ? split[1] : "";
            if ("primary".equalsIgnoreCase(type)) {
                String base = Environment.getExternalStorageDirectory().getAbsolutePath();
                return rel.isEmpty() ? base : base + "/" + rel;
            }
            if (!type.isEmpty()) {
                return "/storage/" + type + (rel.isEmpty() ? "" : "/" + rel);
            }
        } catch (Exception ignored) {}
        return null;
    }

    public static File resolveOrCopyFileUri(Context context, Uri uri, String subDirName) throws Exception {
        // 1. Try resolving primary external storage direct path (zero copy!)
        try {
            if (DocumentsContract.isDocumentUri(context, uri)) {
                String docId = DocumentsContract.getDocumentId(uri);
                if (docId != null && docId.contains(":")) {
                    String[] split = docId.split(":", 2);
                    if ("primary".equalsIgnoreCase(split[0])) {
                        File candidate = new File(Environment.getExternalStorageDirectory(), split[1]);
                        if (candidate.isFile() && candidate.canRead()) {
                            return candidate;
                        }
                    }
                }
            }
        } catch (Exception ignored) {}

        // 2. Fallback: copy into app's private imported/ folder with original filename
        String displayName = queryDisplayName(context, uri);
        if (displayName == null || displayName.trim().isEmpty()) {
            displayName = "imported_" + System.currentTimeMillis();
        }
        displayName = displayName.replaceAll("[\\\\/:*?\"<>|]", "_");

        File destDir = new File(context.getFilesDir(), subDirName);
        if (!destDir.exists()) destDir.mkdirs();
        File dest = new File(destDir, displayName);

        try (InputStream in = context.getContentResolver().openInputStream(uri);
             FileOutputStream out = new FileOutputStream(dest)) {
            if (in == null) throw new IllegalStateException("Cannot open selected file");
            byte[] buf = new byte[32768];
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
        }
        return dest;
    }

    private static String queryDisplayName(Context context, Uri uri) {
        try (Cursor cursor = context.getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                return cursor.getString(0);
            }
        } catch (Exception ignored) {}
        String last = uri.getLastPathSegment();
        return last != null ? last.substring(last.lastIndexOf('/') + 1) : null;
    }
}
