package local.pgrstory.reader;

import java.io.IOException;

/** A place that may hold resources, by the name the page uses, such as "audio/1f02.mp3". */
interface Source {
    /** Returns null when this place does not have it. */
    Item open(String name) throws IOException;
}
