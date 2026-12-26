/** Saves a finished course, then forgets the run. Never the other way round, and never twice at the same time. */
import type { OwnCourse } from './format';
import type { SaveMade } from './save-made';

const keeping = new Map<string, Promise<void>>();

export interface KeepMade {
  course: OwnCourse;
  save: SaveMade;
  /** Runs only after the save. */
  discard: () => void;
}

async function keep({ course, save, discard }: KeepMade): Promise<void> {
  await save(course);
  discard();
}

/** A second call for the same course, as StrictMode makes it, gets the answer of the first. */
export function keepMade(input: KeepMade): Promise<void> {
  const name = `${input.course.id}@${input.course.version}`;
  const running = keeping.get(name);
  if (running !== undefined) return running;
  const next = keep(input).finally(() => keeping.delete(name));
  keeping.set(name, next);
  return next;
}
