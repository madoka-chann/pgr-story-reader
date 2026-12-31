package local.pgrstory.reader;

import android.content.ContentResolver;
import android.content.res.AssetFileDescriptor;
import android.net.Uri;
import android.provider.DocumentsContract;
import java.io.FileInputStream;
import java.io.IOException;

/** A resource package the reader copied to the phone and chose with the system's folder picker. */
final class Tree implements Source {
    private static final String PROBE = "pgr/story-spine-art/index.js";
    private final ContentResolver resolver;
    private final Uri tree;
    private final String root, site, effects;

    private Tree(ContentResolver resolver, Uri tree, String root, String site, String effects) {
        this.resolver = resolver; this.tree = tree; this.root = root; this.site = site; this.effects = effects;
    }

    /** Accepts the package itself, its site folder, or a copy of the private folder. Returns null for anything else. */
    static Tree find(ContentResolver resolver, Uri tree, String release, String effects) {
        String root = DocumentsContract.getTreeDocumentId(tree);
        String[][] layouts = {{"site/", null}, {"", null}, {release + "/site/", null},
            {"releases/" + release + "/site/", effects}, {"private/releases/" + release + "/site/", "private/" + effects}};
        for (String[] layout : layouts) {
            Tree found = new Tree(resolver, tree, root, layout[0], layout[1]);
            if (found.open(PROBE) != null) return found;
        }
        return null;
    }

    private AssetFileDescriptor file(String name) throws IOException {
        String base = !name.startsWith("official-") ? site : effects == null ? null : effects + "/";
        if (base == null) return null;
        // The storage provider names a document by its path, so 56,000 files need no listing.
        String id = root.endsWith(":") || root.endsWith("/") ? root + base + name : root + "/" + base + name;
        try { return resolver.openAssetFileDescriptor(DocumentsContract.buildDocumentUriUsingTree(tree, id), "r"); }
        catch (RuntimeException | java.io.FileNotFoundException absent) { return null; }
    }

    @Override public Item open(String name) {
        long length;
        try (AssetFileDescriptor file = file(name)) {
            if (file == null) return null;
            length = file.getLength();
        } catch (IOException unreadable) { return null; }
        if (length < 0) return null;
        return new Item(length, offset -> {
            AssetFileDescriptor again = file(name);
            if (again == null) throw new IOException("Resource disappeared: " + name);
            FileInputStream in = again.createInputStream();
            Item.skipFully(in, offset);
            return in;
        });
    }
}
