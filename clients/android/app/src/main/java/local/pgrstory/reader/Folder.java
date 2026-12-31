package local.pgrstory.reader;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;

/** Downloaded files, in the app's own folder. */
final class Folder implements Source {
    final File root;

    Folder(File root) { this.root = root; }

    File file(String name) { return new File(root, name); }

    @Override public Item open(String name) {
        File file = file(name);
        if (!file.isFile()) return null;
        return new Item(file.length(), offset -> {
            FileInputStream in = new FileInputStream(file);
            in.getChannel().position(offset);
            return in;
        });
    }

    /** Free space. A folder that is not there yet would report none. */
    long space() { root.mkdirs(); return root.getUsableSpace(); }

    long size() { return size(root); }

    private static long size(File file) {
        File[] children = file.listFiles();
        if (children == null) return file.length();
        long total = 0;
        for (File child : children) total += size(child);
        return total;
    }

    void clear() { delete(root); }

    private static void delete(File file) {
        File[] children = file.listFiles();
        if (children != null) for (File child : children) delete(child);
        file.delete();
    }
}
