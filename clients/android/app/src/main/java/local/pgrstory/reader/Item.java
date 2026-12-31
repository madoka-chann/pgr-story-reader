package local.pgrstory.reader;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;

/** One resource: its length, and a way to read it from any position. */
final class Item {
    interface Opener { InputStream open(long offset) throws IOException; }

    final long length;
    private final Opener opener;

    Item(long length, Opener opener) { this.length = length; this.opener = opener; }

    static Item of(byte[] body) {
        return new Item(body.length, offset -> new ByteArrayInputStream(body, (int) offset, body.length - (int) offset));
    }

    Item until(long end) { return new Item(Math.min(end, length), opener); }

    /**
     * The resource from its first byte. WebView itself skips to the start of a requested range, but reads on to the end
     * of the stream: cut that with until(). Skipping must not read, so the source is opened at the first read.
     */
    InputStream stream() {
        return new InputStream() {
            private long at;
            private InputStream in;

            private InputStream source() throws IOException {
                if (in == null) in = opener.open(at);
                return in;
            }
            @Override public int available() { return (int) Math.min(Integer.MAX_VALUE, length - at); }
            @Override public long skip(long count) throws IOException {
                long step = Math.max(0, Math.min(count, length - at));
                if (in != null) { in.close(); in = null; }
                at += step;
                return step;
            }
            @Override public int read() throws IOException {
                byte[] one = new byte[1];
                return read(one, 0, 1) < 0 ? -1 : one[0] & 0xff;
            }
            @Override public int read(byte[] target, int offset, int count) throws IOException {
                if (count == 0) return 0;
                if (at >= length) return -1;
                int read = source().read(target, offset, (int) Math.min(count, length - at));
                if (read < 0) throw new IOException("Resource ended early");
                at += read;
                return read;
            }
            @Override public void close() throws IOException { if (in != null) in.close(); }
        };
    }

    static long skipFully(InputStream in, long count) throws IOException {
        long left = count;
        while (left > 0) {
            long step = in.skip(left);
            if (step > 0) left -= step;
            else if (in.read() >= 0) left--;
            else throw new IOException("Resource ended early");
        }
        return count;
    }
}
