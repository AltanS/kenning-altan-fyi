/**
 * The one place where a finished course leaves the maker's screen for the shelf of the reader.
 *
 * Resolves when the course is saved for good: the run is discarded right after, so a save that only started
 * would lose a paid course. Throws when it could not save, and the run then stays.
 */
import type { OwnCourse } from './format';

export type SaveMade = (course: OwnCourse) => Promise<void>;

export const saveMade: SaveMade = async () => {
  throw new Error('saveMade is not wired');
};
