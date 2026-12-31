// Whether the reader is done with a section, `place` being the position kept for it. A text has to be read to its
// end. A page that holds only films offers to skip them, so having opened it is enough for its chapter to be finished.
// The tick on a map does not use this: it waits until the films have been played.
export const passed = (section, place) => place?.readToEnd === true || Boolean(section.stageMediaOnly && place);
