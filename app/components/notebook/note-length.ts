import { NOTE_CHARS } from '#app/lib/store/note-limit';

/** The counter appears here, before the note is full. */
const SHOW_LEFT = 200;

export interface NoteLength {
  /** Below 0: that many characters too many. null while there is still a lot of room. */
  left: number | null;
  canSave: boolean;
}

/** A note from before the limit may be longer. It can always be made shorter, but not longer. */
export function noteLength({ note, initial }: { note: string; initial: string }): NoteLength {
  const left = NOTE_CHARS - note.trim().length;
  return { left: left > SHOW_LEFT ? null : left, canSave: left >= 0 || note.trim().length <= initial.length };
}
