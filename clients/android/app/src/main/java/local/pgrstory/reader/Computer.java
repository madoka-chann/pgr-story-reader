package local.pgrstory.reader;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The desktop client on the same network, with sharing turned on. Files read once stay on the phone. */
final class Computer implements Source {
    private static final Pattern ADDRESS = Pattern.compile(
        "(?:http://)?((?:10|127|192\\.168|172\\.(?:1[6-9]|2\\d|3[01]))(?:\\.\\d{1,3}){1,3})(?::(\\d{2,5}))?/?");
    private static final long ROOM = 1L << 30, REST = 15_000;
    private final String base, key;
    private final Folder keep;
    private final ConcurrentHashMap<String, Object> busy = new ConcurrentHashMap<>();
    private volatile long quietUntil;

    Computer(String address, String key, Folder keep) { this.base = normalize(address); this.key = key; this.keep = keep; }

    /** "192.168.1.5" → "http://192.168.1.5:8960/". Only addresses of a private network are accepted. */
    static String normalize(String address) {
        Matcher match = ADDRESS.matcher(address.trim());
        if (!match.matches() || match.group(1).split("\\.").length != 4) throw new IllegalArgumentException("请填写局域网地址，例如 192.168.1.5:8960");
        return "http://" + match.group(1) + ":" + (match.group(2) == null ? "8960" : match.group(2)) + "/";
    }

    private HttpURLConnection connect(String name, long offset) throws IOException {
        HttpURLConnection link = (HttpURLConnection) new URL(base + name).openConnection();
        link.setConnectTimeout(3000);
        link.setReadTimeout(20_000);
        link.setInstanceFollowRedirects(false);
        link.setRequestProperty("X-PGR-Key", key);
        link.setRequestProperty("Accept-Encoding", "identity");
        if (offset > 0) link.setRequestProperty("Range", "bytes=" + offset + "-");
        return link;
    }

    /** Null when all is well, otherwise what the reader can do about it. */
    String test() {
        try {
            HttpURLConnection link = connect("api/v1/health", 0);
            int status = link.getResponseCode();
            link.disconnect();
            quietUntil = 0;
            return status == 200 ? null : status == 403 ? "配对码不对。请看电脑上“资源 → 查看地址和配对码”。" : "电脑返回了错误 " + status + "。";
        } catch (IOException error) {
            return "连不上这台电脑。请确认两边在同一个局域网，电脑客户端开着，并打开了“共享给手机”。";
        }
    }

    @Override public Item open(String name) throws IOException {
        // One missing computer must not make every picture wait for a timeout.
        if (System.currentTimeMillis() < quietUntil) return null;
        try {
            if (!name.startsWith("video/")) {
                Object mine = new Object(), other = busy.putIfAbsent(name, mine);
                Object lock = other == null ? mine : other;
                synchronized (lock) {
                    try {
                        Item saved = keep.open(name);
                        if (saved != null) return saved;
                        if (keep.space() > ROOM) return fetch(name, null) ? keep.open(name) : null;
                    } finally { busy.remove(name, lock); }
                }
            }
            HttpURLConnection head = connect(name, 0);
            head.setRequestMethod("HEAD");
            int status = head.getResponseCode();
            long length = head.getContentLengthLong();
            head.disconnect();
            if (status != 200 || length < 0) return null;
            return new Item(length, offset -> {
                HttpURLConnection link = connect(name, offset);
                if (link.getResponseCode() != (offset > 0 ? 206 : 200)) throw new IOException("Unexpected answer for " + name);
                return link.getInputStream();
            });
        } catch (java.net.ConnectException | java.net.SocketTimeoutException | java.net.NoRouteToHostException | java.net.UnknownHostException error) {
            quietUntil = System.currentTimeMillis() + REST;
            return null;
        }
    }

    /** Saves one file. With a digest the content must match it. Returns false when the computer does not have it. */
    boolean fetch(String name, String sha256) throws IOException {
        HttpURLConnection link = connect(name, 0);
        try {
            if (link.getResponseCode() != 200) return false;
            long length = link.getContentLengthLong(), read = 0;
            File target = keep.file(name), part = new File(target.getPath() + "." + Thread.currentThread().getId() + ".part");
            File parent = target.getParentFile();
            if (!parent.isDirectory() && !parent.mkdirs() && !parent.isDirectory()) throw new IOException("无法写入手机存储");
            MessageDigest digest = digest();
            try (InputStream in = link.getInputStream(); FileOutputStream out = new FileOutputStream(part)) {
                byte[] buffer = new byte[64 * 1024];
                for (int count; (count = in.read(buffer)) >= 0; read += count) { out.write(buffer, 0, count); digest.update(buffer, 0, count); }
            } catch (IOException error) { part.delete(); throw error; }
            boolean good = (length < 0 || read == length) && (sha256 == null || hex(digest.digest()).equals(sha256));
            if (!good || !part.renameTo(target)) { part.delete(); throw new IOException("文件校验失败：" + name); }
            return true;
        } finally { link.disconnect(); }
    }

    private static MessageDigest digest() {
        try { return MessageDigest.getInstance("SHA-256"); } catch (NoSuchAlgorithmException never) { throw new AssertionError(never); }
    }
    private static String hex(byte[] bytes) {
        StringBuilder text = new StringBuilder();
        for (byte b : bytes) text.append(Character.forDigit(b >> 4 & 15, 16)).append(Character.forDigit(b & 15, 16));
        return text.toString();
    }

}
