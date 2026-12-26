import type { OwnPart } from '#app/lib/own-course/format';

/** Where each exercise stands in its course, "2.01", by its id. The id is random and says nothing to a person. */
export type ExercisePlaces = ReadonlyMap<string, string>;

export function exercisePlaces(parts: readonly Pick<OwnPart, 'items'>[]): ExercisePlaces {
  return new Map(parts.flatMap(({ items }, part) => items.map(({ id }, at) => [id, `${part + 1}.${String(at + 1).padStart(2, '0')}`] as const)));
}
