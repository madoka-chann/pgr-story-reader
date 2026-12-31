package local.pgrstory.reader;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

/** Answers every request of the page, by the same addresses as scripts/site-server.cjs. Nothing reaches the network from the page. */
final class Library {
    static final String ORIGIN = "https://pgr.localhost";
    static final String BLANK = "/__client/blank";
    private static final Pattern PAGE = Pattern.compile("|index\\.html|directory|(?:movie|book)/[\\w-]+/?");
    private static final Pattern MOVIE = Pattern.compile("api/v1/movies/([\\w-]+)");
    private static final Pattern RANGE = Pattern.compile("bytes=(\\d*)-(\\d*)");
    private static final String POLICY = "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; "
        + "img-src 'self' data: blob:; media-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; worker-src 'self' blob:";
    private static final Map<String, String> TYPES = new HashMap<>();
    static {
        String[] rows = {"html text/html", "css text/css", "js text/javascript", "json application/json", "gz application/json", "mp3 audio/mpeg",
            "m4a audio/mp4", "wav audio/wav", "mp4 video/mp4", "webm video/webm", "vtt text/vtt", "png image/png", "webp image/webp",
            "jpg image/jpeg", "txt text/plain", "glb model/gltf-binary"};
        for (String row : rows) { String[] pair = row.split(" "); TYPES.put(pair[0], pair[1]); }
    }

    private final Source packaged;
    /** In the order they are asked: downloaded files, the reader's folder, the computer. */
    final List<Source> others = new CopyOnWriteArrayList<>();
    /** The script the page runs before everything else. */
    volatile String bridge = "";

    Library(Source packaged) { this.packaged = packaged; }

    /** `computer` is false when only files already on the phone count. */
    Item find(String name, boolean computer) throws IOException {
        Item item = packaged.open(name);
        for (Source source : others) if (item == null && (computer || !(source instanceof Computer))) item = source.open(name);
        return item;
    }

    WebResourceResponse answer(WebResourceRequest request) {
        Uri url = request.getUrl();
        String scheme = url.getScheme();
        if ("data".equals(scheme) || "blob".equals(scheme)) return null;
        if (!url.toString().startsWith(ORIGIN + "/")) return empty(403, "Forbidden");
        try { return answer(url.getPath().substring(1), request.getRequestHeaders().get("Range")); }
        catch (IOException | RuntimeException error) {
            android.util.Log.w("PGR", "request " + url.getPath(), error);
            return empty(404, "Not Found");
        }
    }

    private WebResourceResponse answer(String name, String range) throws IOException {
        if (("/" + name).equals(BLANK)) return whole("text/html", Item.of("<!doctype html><title></title>".getBytes(StandardCharsets.UTF_8)));
        if (name.equals("__client/bridge.js")) return whole("text/javascript", Item.of(bridge.getBytes(StandardCharsets.UTF_8)));
        if (name.contains("..") || name.contains("\\")) return empty(404, "Not Found");
        if (PAGE.matcher(name).matches()) return whole("text/html", packaged.open("index.html"));
        Matcher movie = MOVIE.matcher(name);
        if (movie.matches()) {
            Item scene = packaged.open("api/v1/movies/" + movie.group(1).toUpperCase(Locale.ROOT) + ".gz");
            return scene == null ? empty(404, "Not Found") : whole("application/json", unpack(scene));
        }
        if (name.equals("api/v1/catalog") || name.equals("api/v1/health")) return whole("application/json", packaged.open(name));
        if (name.startsWith("api/v1/lifetree-assets/")) {
            Item art = packaged.open(name);
            // The page draws its own version of a picture that is not there.
            return art == null ? empty(204, "No Content") : whole(type(name), art);
        }
        Item item = find(name, true);
        if (item == null) return empty(404, "Not Found");
        if (name.endsWith(".gz")) return whole("application/json", unpack(item));
        return range == null ? whole(type(name), item) : part(type(name), item, range);
    }

    private static String type(String name) {
        String type = TYPES.get(name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT));
        return type == null ? "application/octet-stream" : type;
    }

    /** WebView adds Content-Length itself. */
    private static Map<String, String> headers() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Content-Security-Policy", POLICY);
        headers.put("X-Content-Type-Options", "nosniff");
        headers.put("Cache-Control", "no-store");
        return headers;
    }

    private static WebResourceResponse whole(String type, Item item) {
        Map<String, String> headers = headers();
        headers.put("Accept-Ranges", "bytes");
        return new WebResourceResponse(type, type.startsWith("text/") || type.endsWith("json") ? "utf-8" : null, 200, "OK", headers, item.stream());
    }

    private static WebResourceResponse part(String type, Item item, String range) {
        Matcher match = RANGE.matcher(range.trim());
        if (!match.matches() || match.group(1).isEmpty() && match.group(2).isEmpty()) return whole(type, item);
        long last = item.length - 1;
        long from = match.group(1).isEmpty() ? Math.max(0, item.length - Long.parseLong(match.group(2))) : Long.parseLong(match.group(1));
        long to = match.group(1).isEmpty() || match.group(2).isEmpty() ? last : Math.min(last, Long.parseLong(match.group(2)));
        if (from > to) return empty(416, "Range Not Satisfiable");
        Map<String, String> headers = headers();
        headers.put("Accept-Ranges", "bytes");
        headers.put("Content-Range", "bytes " + from + "-" + to + "/" + item.length);
        return new WebResourceResponse(type, null, 206, "Partial Content", headers, item.until(to + 1).stream());
    }

    private static WebResourceResponse empty(int status, String reason) {
        return new WebResourceResponse("text/plain", "utf-8", status, reason, headers(), new ByteArrayInputStream(new byte[0]));
    }

    /** Scenes and effects are stored packed. WebView does not apply Content-Encoding to an intercepted answer. */
    private static Item unpack(Item packed) throws IOException {
        try (InputStream in = new GZIPInputStream(packed.stream(), 32 * 1024)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream(256 * 1024);
            byte[] buffer = new byte[32 * 1024];
            for (int count; (count = in.read(buffer)) >= 0; ) out.write(buffer, 0, count);
            return Item.of(out.toByteArray());
        }
    }
}
