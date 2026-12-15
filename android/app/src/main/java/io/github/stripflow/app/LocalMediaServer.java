package io.github.stripflow.app;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

public final class LocalMediaServer {
    private static LocalMediaServer instance;

    private ServerSocket serverSocket;
    private ExecutorService pool;
    private volatile boolean running = false;
    private int port = 0;

    private final Map<String, ZipFile> zipCache = new LinkedHashMap<String, ZipFile>(8, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, ZipFile> eldest) {
            if (size() > 6) {
                try { eldest.getValue().close(); } catch (Exception ignored) {}
                return true;
            }
            return false;
        }
    };

    private LocalMediaServer() {}

    public static synchronized LocalMediaServer getInstance() {
        if (instance == null) {
            instance = new LocalMediaServer();
        }
        instance.ensureStarted();
        return instance;
    }

    public synchronized void ensureStarted() {
        if (running && serverSocket != null && !serverSocket.isClosed()) return;
        try {
            serverSocket = new ServerSocket(0, 64, InetAddress.getByName("127.0.0.1"));
            port = serverSocket.getLocalPort();
            running = true;
            pool = Executors.newFixedThreadPool(8);
            Thread acceptThread = new Thread(this::acceptLoop, "StripFlow-MediaServer");
            acceptThread.setDaemon(true);
            acceptThread.start();
        } catch (IOException e) {
            running = false;
        }
    }

    public String buildLocalUrl(String filePath) {
        ensureStarted();
        return "http://127.0.0.1:" + port + "/local?path=" + encode(filePath);
    }

    public String buildArchiveUrl(String zipPath, String entryName) {
        ensureStarted();
        return "http://127.0.0.1:" + port + "/archive?zip=" + encode(zipPath) + "&entry=" + encode(entryName);
    }

    public synchronized void clearZipCache() {
        for (ZipFile zf : zipCache.values()) {
            try { zf.close(); } catch (Exception ignored) {}
        }
        zipCache.clear();
    }

    private ZipFile getZipFile(String zipPath) throws IOException {
        synchronized (zipCache) {
            ZipFile zf = zipCache.get(zipPath);
            if (zf != null) return zf;
            zf = new ZipFile(new File(zipPath));
            zipCache.put(zipPath, zf);
            return zf;
        }
    }

    private void acceptLoop() {
        while (running && serverSocket != null && !serverSocket.isClosed()) {
            try {
                Socket client = serverSocket.accept();
                pool.execute(() -> handleClient(client));
            } catch (IOException e) {
                if (!running) break;
            }
        }
    }

    private void handleClient(Socket socket) {
        try (Socket s = socket) {
            s.setSoTimeout(10000);
            BufferedReader reader = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8));
            String requestLine = reader.readLine();
            if (requestLine == null || !requestLine.startsWith("GET ")) return;
            String[] parts = requestLine.split(" ");
            if (parts.length < 2) return;
            String uri = parts[1];
            // Drain headers
            String line;
            while ((line = reader.readLine()) != null && !line.isEmpty()) {}

            OutputStream out = s.getOutputStream();
            int qIdx = uri.indexOf('?');
            String path = qIdx >= 0 ? uri.substring(0, qIdx) : uri;
            String query = qIdx >= 0 ? uri.substring(qIdx + 1) : "";

            if ("/local".equals(path)) {
                String filePath = getQueryParam(query, "path");
                File f = filePath != null ? new File(filePath) : null;
                if (f == null || !f.isFile()) {
                    send404(out);
                    return;
                }
                sendStream(out, new FileInputStream(f), f.length(), NaturalSort.getMimeType(f.getName()));
            } else if ("/archive".equals(path)) {
                String zipPath = getQueryParam(query, "zip");
                String entryName = getQueryParam(query, "entry");
                if (zipPath == null || entryName == null) {
                    send404(out);
                    return;
                }
                ZipFile zf = getZipFile(zipPath);
                ZipEntry entry = zf.getEntry(entryName);
                if (entry == null) {
                    send404(out);
                    return;
                }
                sendStream(out, zf.getInputStream(entry), entry.getSize(), NaturalSort.getMimeType(entryName));
            } else {
                send404(out);
            }
        } catch (Exception ignored) {
        }
    }

    private void sendStream(OutputStream out, InputStream in, long length, String mime) throws IOException {
        try (InputStream stream = in) {
            StringBuilder headers = new StringBuilder();
            headers.append("HTTP/1.1 200 OK\r\n");
            headers.append("Content-Type: ").append(mime).append("\r\n");
            if (length >= 0) {
                headers.append("Content-Length: ").append(length).append("\r\n");
            }
            headers.append("Cache-Control: public, max-age=3600\r\n");
            headers.append("Access-Control-Allow-Origin: *\r\n");
            headers.append("Connection: close\r\n\r\n");
            out.write(headers.toString().getBytes(StandardCharsets.UTF_8));
            byte[] buf = new byte[32768];
            int n;
            while ((n = stream.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            out.flush();
        }
    }

    private void send404(OutputStream out) throws IOException {
        out.write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".getBytes(StandardCharsets.UTF_8));
        out.flush();
    }

    private static String encode(String s) {
        try {
            return URLEncoder.encode(s, "UTF-8");
        } catch (Exception e) {
            return s;
        }
    }

    private static String getQueryParam(String query, String key) {
        for (String pair : query.split("&")) {
            int eq = pair.indexOf('=');
            if (eq > 0 && pair.substring(0, eq).equals(key)) {
                try {
                    return URLDecoder.decode(pair.substring(eq + 1), "UTF-8");
                } catch (Exception e) {
                    return pair.substring(eq + 1);
                }
            }
        }
        return null;
    }
}
