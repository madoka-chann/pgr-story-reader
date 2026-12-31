package local.pgrstory.reader;

import android.content.res.AssetManager;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.function.BooleanSupplier;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Downloads by chapter. The lists in the APK (chapters/index.json and one file per chapter) name every file with its
 * size and SHA-256; a download is a GET per missing file, so it can stop at any point and go on later.
 */
final class Chapters {
    static final class Chapter {
        final String id, title, category;
        final int files;
        final long bytes;
        final boolean included;
        Chapter(JSONObject row, Set<String> packed) throws JSONException {
            id = row.getString("id"); title = row.getString("title"); category = row.getString("category");
            files = row.getInt("files"); bytes = row.getLong("bytes"); included = packed.contains(id);
        }
    }

    final String release, effects;
    final List<Chapter> all = new ArrayList<>();
    private final AssetManager assets;

    Chapters(AssetManager assets) throws IOException, JSONException {
        this.assets = assets;
        JSONObject index = new JSONObject(text("chapters/index.json"));
        release = index.getString("release");
        effects = index.getString("effects");
        Set<String> packed = new HashSet<>();
        JSONArray included = index.getJSONArray("included"), rows = index.getJSONArray("chapters");
        for (int i = 0; i < included.length(); i++) packed.add(included.getString(i));
        for (int i = 0; i < rows.length(); i++) all.add(new Chapter(rows.getJSONObject(i), packed));
    }

    private String text(String path) throws IOException {
        try (InputStream in = assets.open(path)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[64 * 1024];
            for (int count; (count = in.read(buffer)) >= 0; ) out.write(buffer, 0, count);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    /** Runs on a worker thread. Reports finished and total bytes. */
    void download(Chapter chapter, Library library, Folder folder, Computer computer, BiConsumer<Long, Long> progress, BooleanSupplier stopped)
            throws IOException, JSONException {
        JSONArray rows = new JSONArray(text("chapters/" + chapter.id + ".json"));
        long done = 0;
        if (folder.space() < chapter.bytes + (200L << 20)) throw new IOException("手机存储空间不够");
        for (int i = 0; i < rows.length() && !stopped.getAsBoolean(); i++) {
            JSONArray row = rows.getJSONArray(i);
            String name = row.getString(0);
            Item present = library.find(name, false);
            if ((present == null || present.length != row.getLong(1)) && !computer.fetch(name, row.getString(2)))
                throw new IOException("电脑上没有这个文件：" + name);
            done += row.getLong(1);
            progress.accept(done, chapter.bytes);
        }
    }
}
