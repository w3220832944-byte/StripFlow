package io.github.stripflow.app;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Comparator;
import java.util.Locale;

public final class NaturalSort {
    private NaturalSort() {}

    public static final Comparator<String> COMPARATOR = (a, b) -> {
        if (a == null && b == null) return 0;
        if (a == null) return -1;
        if (b == null) return 1;
        int ia = 0, ib = 0;
        int na = a.length(), nb = b.length();
        while (ia < na && ib < nb) {
            char ca = a.charAt(ia);
            char cb = b.charAt(ib);
            if (Character.isDigit(ca) && Character.isDigit(cb)) {
                int za = ia;
                while (za < na && a.charAt(za) == '0') za++;
                int zb = ib;
                while (zb < nb && b.charAt(zb) == '0') zb++;
                int ea = za;
                while (ea < na && Character.isDigit(a.charAt(ea))) ea++;
                int eb = zb;
                while (eb < nb && Character.isDigit(b.charAt(eb))) eb++;
                int lenA = ea - za;
                int lenB = eb - zb;
                if (lenA != lenB) return Integer.compare(lenA, lenB);
                for (int k = 0; k < lenA; k++) {
                    char da = a.charAt(za + k);
                    char db = b.charAt(zb + k);
                    if (da != db) return Character.compare(da, db);
                }
                int rawLenA = ea - ia;
                int rawLenB = eb - ib;
                if (rawLenA != rawLenB) return Integer.compare(rawLenA, rawLenB);
                ia = ea;
                ib = eb;
            } else {
                char la = Character.toLowerCase(ca);
                char lb = Character.toLowerCase(cb);
                if (la != lb) return Character.compare(la, lb);
                ia++;
                ib++;
            }
        }
        return Integer.compare(na - ia, nb - ib);
    };

    public static String extOf(String name) {
        if (name == null) return "";
        int dot = name.lastIndexOf('.');
        if (dot < 0 || dot == name.length() - 1) return "";
        return name.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    public static String stripExt(String name) {
        if (name == null) return "";
        int dot = name.lastIndexOf('.');
        return dot > 0 ? name.substring(0, dot) : name;
    }

    public static boolean isImage(String name) {
        String e = extOf(name);
        return e.equals("jpg") || e.equals("jpeg") || e.equals("png")
            || e.equals("webp") || e.equals("gif") || e.equals("bmp") || e.equals("avif");
    }

    public static boolean isZipArchive(String name) {
        String e = extOf(name);
        return e.equals("zip") || e.equals("cbz");
    }

    public static boolean isNovel(String name) {
        String e = extOf(name);
        return e.equals("txt") || e.equals("epub");
    }

    public static String getMimeType(String name) {
        switch (extOf(name)) {
            case "jpg":
            case "jpeg": return "image/jpeg";
            case "png": return "image/png";
            case "webp": return "image/webp";
            case "gif": return "image/gif";
            case "bmp": return "image/bmp";
            case "avif": return "image/avif";
            case "svg": return "image/svg+xml";
            case "css": return "text/css";
            default: return "application/octet-stream";
        }
    }

    public static String sha1Id(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-1");
            byte[] hash = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 8 && i < hash.length; i++) {
                sb.append(String.format("%02x", hash[i]));
            }
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString(input.hashCode());
        }
    }
}
