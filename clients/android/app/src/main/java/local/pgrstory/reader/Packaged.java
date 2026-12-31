package local.pgrstory.reader;

import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;

/** Files in the APK. Packed files carry one more letter there, see clients/shared/export.cjs. */
final class Packaged implements Source {
    private final AssetManager assets;

    Packaged(AssetManager assets) { this.assets = assets; }

    @Override public Item open(String name) throws IOException {
        String path = "site/" + (name.endsWith(".gz") ? name + "z" : name);
        try (AssetFileDescriptor file = assets.openFd(path)) {
            return new Item(file.getLength(), offset -> {
                AssetFileDescriptor again = assets.openFd(path);
                FileInputStream in = again.createInputStream();
                Item.skipFully(in, offset);
                return in;
            });
        } catch (FileNotFoundException absentOrCompressed) { /* text files are compressed and have no descriptor */ }
        long length;
        try (InputStream in = assets.open(path)) { length = in.available(); }
        catch (FileNotFoundException absent) { return null; }
        return new Item(length, offset -> {
            InputStream in = assets.open(path);
            Item.skipFully(in, offset);
            return in;
        });
    }
}
