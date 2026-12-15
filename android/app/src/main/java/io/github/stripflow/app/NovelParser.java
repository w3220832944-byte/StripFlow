package io.github.stripflow.app;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

public final class NovelParser {
    private static final Pattern CHAPTER_RE = Pattern.compile(
        "^(?:第[0-9一二两三四五六七八九十百千万零〇]+[章节回卷集部篇话]|Chapter\\s+\\d+|CHAPTER\\s+\\d+|番外|序章|楔子|尾声|引子|后记|前言).*$",
        Pattern.CASE_INSENSITIVE
    );

    private NovelParser() {}

    public static String decodeTextSmart(byte[] bytes) {
        if (bytes.length >= 3 && (bytes[0] & 0xFF) == 0xEF && (bytes[1] & 0xFF) == 0xBB && (bytes[2] & 0xFF) == 0xBF) {
            return new String(bytes, 3, bytes.length - 3, StandardCharsets.UTF_8);
        }
        if (bytes.length >= 2 && (bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xFE) {
            return new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16LE);
        }
        if (bytes.length >= 2 && (bytes[0] & 0xFF) == 0xFE && (bytes[1] & 0xFF) == 0xFF) {
            return new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16BE);
        }
        try {
            CharsetDecoder dec = StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT);
            return dec.decode(ByteBuffer.wrap(bytes)).toString();
        } catch (CharacterCodingException e) {
            try {
                return new String(bytes, Charset.forName("GB18030"));
            } catch (Exception ex) {
                return new String(bytes, StandardCharsets.UTF_8);
            }
        }
    }

    public static JSONObject parseTxt(File file, boolean includeContent) throws Exception {
        return parseTxt(file, includeContent, 0);
    }

    private static NovelCache.ParsedTxt loadOrParseTxt(File file) throws Exception {
        NovelCache.ParsedTxt cached = NovelCache.getTxt(file);
        if (cached != null) return cached;

        byte[] raw = readAllBytes(file);
        String text = decodeTextSmart(raw).replace("\r\n", "\n").replace('\r', '\n');
        String[] lines = text.split("\n");

        List<String> titles = new ArrayList<>();
        List<List<String>> bodies = new ArrayList<>();
        String curTitle = "正文";
        List<String> curParas = new ArrayList<>();

        for (String rawLine : lines) {
            String trimmed = rawLine.trim();
            if (trimmed.isEmpty()) continue;
            if (trimmed.length() <= 45 && CHAPTER_RE.matcher(trimmed).matches()) {
                if (!curParas.isEmpty()) {
                    titles.add(curTitle);
                    bodies.add(curParas);
                    curParas = new ArrayList<>();
                }
                curTitle = trimmed;
            } else {
                curParas.add(trimmed);
            }
        }
        if (!curParas.isEmpty() || titles.isEmpty()) {
            titles.add(curTitle);
            bodies.add(curParas);
        }

        if (titles.size() == 1 && bodies.get(0).size() > 160) {
            List<String> all = bodies.get(0);
            titles.clear();
            bodies.clear();
            int chunk = 120;
            for (int i = 0; i < all.size(); i += chunk) {
                int idx = (i / chunk) + 1;
                titles.add("第 " + idx + " 节");
                bodies.add(all.subList(i, Math.min(all.size(), i + chunk)));
            }
        }

        NovelCache.ParsedTxt parsed = new NovelCache.ParsedTxt(file.lastModified(), titles, bodies);
        NovelCache.putTxt(file, parsed);
        return parsed;
    }

    public static JSONObject parseTxt(File file, boolean includeContent, int initialChapterIndex) throws Exception {
        NovelCache.ParsedTxt parsed = loadOrParseTxt(file);
        int total = parsed.titles.size();

        JSONObject obj = new JSONObject();
        obj.put("id", NaturalSort.sha1Id(file.getAbsolutePath()));
        obj.put("kind", "novel");
        obj.put("title", NaturalSort.stripExt(file.getName()));
        obj.put("sourcePath", file.getAbsolutePath());
        obj.put("sourceType", "txt");
        obj.put("coverUrl", JSONObject.NULL);
        obj.put("chapterCount", total);
        obj.put("addedAt", System.currentTimeMillis());

        if (includeContent) {
            int center = Math.max(0, Math.min(total - 1, initialChapterIndex));
            JSONArray chapters = new JSONArray();
            for (int i = 0; i < total; i++) {
                JSONObject ch = new JSONObject();
                ch.put("id", "ch-" + i);
                ch.put("title", parsed.titles.get(i));
                if (i >= center - 1 && i <= center + 2) {
                    JSONArray paras = new JSONArray();
                    for (String p : parsed.bodies.get(i)) paras.put(p);
                    ch.put("paragraphs", paras);
                }
                chapters.put(ch);
            }
            obj.put("chapters", chapters);
        }
        return obj;
    }

    public static JSONObject getChapter(File file, int chapterIndex) throws Exception {
        String ext = NaturalSort.extOf(file.getName());
        if ("txt".equals(ext)) {
            NovelCache.ParsedTxt parsed = loadOrParseTxt(file);
            int idx = Math.max(0, Math.min(parsed.titles.size() - 1, chapterIndex));
            JSONObject ch = new JSONObject();
            ch.put("id", "ch-" + idx);
            ch.put("title", parsed.titles.get(idx));
            JSONArray paras = new JSONArray();
            for (String p : parsed.bodies.get(idx)) paras.put(p);
            ch.put("paragraphs", paras);
            return ch;
        }
        if ("epub".equals(ext)) {
            LocalMediaServer server = LocalMediaServer.getInstance();
            try (ZipFile zf = new ZipFile(file)) {
                NovelCache.ParsedEpub meta = loadOrParseEpubMeta(file, zf, server);
                int idx = Math.max(0, Math.min(meta.spineEntries.size() - 1, chapterIndex));
                return buildEpubChapter(zf, file.getAbsolutePath(), meta.spineEntries.get(idx), idx, server);
            }
        }
        throw new IllegalArgumentException("Unsupported novel format");
    }

    private static NovelCache.ParsedEpub loadOrParseEpubMeta(File file, ZipFile zf, LocalMediaServer server) throws Exception {
        NovelCache.ParsedEpub cached = NovelCache.getEpub(file);
        if (cached != null) return cached;

        String opfPath = findOpfPath(zf);
        String opfDir = opfPath.contains("/") ? opfPath.substring(0, opfPath.lastIndexOf('/') + 1) : "";
        String opfXml = readZipEntryText(zf, opfPath);

        String title = extractTagText(opfXml, "dc:title");
        if (title == null || title.trim().isEmpty()) title = extractTagText(opfXml, "title");
        if (title == null || title.trim().isEmpty()) title = NaturalSort.stripExt(file.getName());
        String author = extractTagText(opfXml, "dc:creator");

        Map<String, String> manifestHref = new HashMap<>();
        Map<String, String> manifestType = new HashMap<>();
        String coverId = extractMetaCoverId(opfXml);
        String coverEntry = null;

        Matcher itemM = Pattern.compile("<item\\b([^>]+)/?>", Pattern.CASE_INSENSITIVE).matcher(opfXml);
        while (itemM.find()) {
            String attrs = itemM.group(1);
            String id = extractAttr(attrs, "id");
            String href = extractAttr(attrs, "href");
            String mediaType = extractAttr(attrs, "media-type");
            String props = extractAttr(attrs, "properties");
            if (id != null && href != null) {
                String resolved = normalizeZipPath(opfDir + href);
                manifestHref.put(id, resolved);
                if (mediaType != null) manifestType.put(id, mediaType);
                if ((props != null && props.contains("cover-image"))
                    || (coverId != null && coverId.equals(id))) {
                    coverEntry = resolved;
                }
            }
        }
        if (coverEntry == null) {
            for (Map.Entry<String, String> e : manifestHref.entrySet()) {
                String mt = manifestType.getOrDefault(e.getKey(), "");
                if (mt.startsWith("image/") && e.getValue().toLowerCase(Locale.ROOT).contains("cover")) {
                    coverEntry = e.getValue();
                    break;
                }
            }
        }

        List<String> spineEntries = new ArrayList<>();
        List<String> chTitles = new ArrayList<>();
        Matcher refM = Pattern.compile("<itemref\\b([^>]+)/?>", Pattern.CASE_INSENSITIVE).matcher(opfXml);
        int idx = 0;
        while (refM.find()) {
            String idref = extractAttr(refM.group(1), "idref");
            if (idref != null && manifestHref.containsKey(idref)) {
                spineEntries.add(manifestHref.get(idref));
                chTitles.add("第 " + (idx + 1) + " 章");
                idx++;
            }
        }

        String coverUrl = coverEntry != null ? server.buildArchiveUrl(file.getAbsolutePath(), coverEntry) : null;
        NovelCache.ParsedEpub parsed = new NovelCache.ParsedEpub(
            file.lastModified(), title.trim(), author != null ? author.trim() : null, coverUrl, spineEntries, chTitles
        );
        NovelCache.putEpub(file, parsed);
        return parsed;
    }

    private static JSONObject buildEpubChapter(ZipFile zf, String zipPath, String entryPath, int i, LocalMediaServer server) throws Exception {
        String rawHtml = readZipEntryText(zf, entryPath);
        if (rawHtml == null) rawHtml = "";
        String chTitle = extractTagText(rawHtml, "h1");
        if (chTitle == null || chTitle.trim().isEmpty()) chTitle = extractTagText(rawHtml, "h2");
        if (chTitle == null || chTitle.trim().isEmpty()) chTitle = extractTagText(rawHtml, "title");
        if (chTitle != null) chTitle = chTitle.replaceAll("<[^>]+>", "").trim();
        if (chTitle == null || chTitle.isEmpty()) chTitle = "第 " + (i + 1) + " 章";

        String bodyHtml = extractBodyHtml(rawHtml);
        String entryDir = entryPath.contains("/") ? entryPath.substring(0, entryPath.lastIndexOf('/') + 1) : "";
        bodyHtml = rewriteHtmlImages(bodyHtml, entryDir, zipPath, server);

        JSONObject ch = new JSONObject();
        ch.put("id", "epub-" + i);
        ch.put("title", chTitle);
        ch.put("html", bodyHtml);
        return ch;
    }

    public static JSONObject parseEpub(File file, boolean includeContent) throws Exception {
        return parseEpub(file, includeContent, 0);
    }

    public static JSONObject parseEpub(File file, boolean includeContent, int initialChapterIndex) throws Exception {
        LocalMediaServer server = LocalMediaServer.getInstance();
        try (ZipFile zf = new ZipFile(file)) {
            NovelCache.ParsedEpub meta = loadOrParseEpubMeta(file, zf, server);
            int total = meta.spineEntries.size();

            JSONObject obj = new JSONObject();
            obj.put("id", NaturalSort.sha1Id(file.getAbsolutePath()));
            obj.put("kind", "novel");
            obj.put("title", meta.title);
            if (meta.author != null && !meta.author.isEmpty()) obj.put("author", meta.author);
            obj.put("sourcePath", file.getAbsolutePath());
            obj.put("sourceType", "epub");
            obj.put("coverUrl", meta.coverUrl != null ? meta.coverUrl : JSONObject.NULL);
            obj.put("chapterCount", Math.max(1, total));
            obj.put("addedAt", System.currentTimeMillis());

            if (includeContent) {
                int center = Math.max(0, Math.min(total - 1, initialChapterIndex));
                JSONArray chapters = new JSONArray();
                for (int i = 0; i < total; i++) {
                    if (i >= center - 1 && i <= center + 2) {
                        chapters.put(buildEpubChapter(zf, file.getAbsolutePath(), meta.spineEntries.get(i), i, server));
                    } else {
                        JSONObject ch = new JSONObject();
                        ch.put("id", "epub-" + i);
                        ch.put("title", meta.chapterTitles.get(i));
                        chapters.put(ch);
                    }
                }
                obj.put("chapters", chapters);
            }
            return obj;
        }
    }

    private static String findOpfPath(ZipFile zf) throws Exception {
        String container = readZipEntryText(zf, "META-INF/container.xml");
        if (container != null) {
            Matcher m = Pattern.compile("full-path\\s*=\\s*[\"']([^\"']+)[\"']").matcher(container);
            if (m.find()) return m.group(1);
        }
        java.util.Enumeration<? extends ZipEntry> entries = zf.entries();
        while (entries.hasMoreElements()) {
            String name = entries.nextElement().getName();
            if (name.toLowerCase(Locale.ROOT).endsWith(".opf")) return name;
        }
        throw new IllegalArgumentException("Invalid EPUB: OPF not found");
    }

    private static String rewriteHtmlImages(String html, String baseDir, String zipPath, LocalMediaServer server) {
        Matcher m = Pattern.compile("(src|xlink:href)\\s*=\\s*([\"'])([^\"']+)\\2", Pattern.CASE_INSENSITIVE).matcher(html);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            String attr = m.group(1);
            String quote = m.group(2);
            String val = m.group(3);
            if (val.startsWith("http://") || val.startsWith("https://") || val.startsWith("data:")) {
                m.appendReplacement(sb, Matcher.quoteReplacement(m.group(0)));
            } else {
                String clean = val.split("#")[0].split("\\?")[0];
                String resolved = normalizeZipPath(baseDir + clean);
                String url = server.buildArchiveUrl(zipPath, resolved);
                m.appendReplacement(sb, Matcher.quoteReplacement(attr + "=" + quote + url + quote));
            }
        }
        m.appendTail(sb);
        return sb.toString();
    }

    private static String extractBodyHtml(String html) {
        Matcher m = Pattern.compile("<body[^>]*>([\\s\\S]*?)</body>", Pattern.CASE_INSENSITIVE).matcher(html);
        String body = m.find() ? m.group(1) : html;
        return body.replaceAll("(?is)<script[^>]*>[\\s\\S]*?</script>", "")
            .replaceAll("(?is)<style[^>]*>[\\s\\S]*?</style>", "");
    }

    private static String extractTagText(String xml, String tag) {
        if (xml == null) return null;
        Matcher m = Pattern.compile("<" + Pattern.quote(tag) + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + Pattern.quote(tag) + ">", Pattern.CASE_INSENSITIVE).matcher(xml);
        return m.find() ? m.group(1).trim() : null;
    }

    private static String extractMetaCoverId(String opfXml) {
        Matcher m = Pattern.compile("<meta\\b([^>]+)/?>", Pattern.CASE_INSENSITIVE).matcher(opfXml);
        while (m.find()) {
            String attrs = m.group(1);
            if ("cover".equalsIgnoreCase(extractAttr(attrs, "name"))) {
                return extractAttr(attrs, "content");
            }
        }
        return null;
    }

    private static String extractAttr(String attrs, String name) {
        Matcher m = Pattern.compile("\\b" + Pattern.quote(name) + "\\s*=\\s*[\"']([^\"']+)[\"']", Pattern.CASE_INSENSITIVE).matcher(attrs);
        return m.find() ? m.group(1) : null;
    }

    private static String normalizeZipPath(String p) {
        String[] parts = p.replace('\\', '/').split("/");
        List<String> stack = new ArrayList<>();
        for (String part : parts) {
            if (part.isEmpty() || ".".equals(part)) continue;
            if ("..".equals(part)) {
                if (!stack.isEmpty()) stack.remove(stack.size() - 1);
            } else {
                stack.add(part);
            }
        }
        return String.join("/", stack);
    }

    private static String readZipEntryText(ZipFile zf, String path) {
        try {
            ZipEntry entry = zf.getEntry(path);
            if (entry == null) return null;
            try (InputStream in = zf.getInputStream(entry)) {
                return decodeTextSmart(readAllBytes(in));
            }
        } catch (Exception e) {
            return null;
        }
    }

    private static byte[] readAllBytes(File file) throws Exception {
        try (FileInputStream fis = new FileInputStream(file)) {
            return readAllBytes(fis);
        }
    }

    private static byte[] readAllBytes(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
        return out.toByteArray();
    }
}
