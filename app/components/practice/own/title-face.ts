import { ownPartOf } from '#app/lib/tutor/plan/item-key';

/** The display face has no ş, ğ and İ. A title that a model wrote can hold any letter, so it stands in the text face. */
export function titleFace(unitId: string): 'font-display' | 'font-sans' {
  return ownPartOf(unitId) === null ? 'font-display' : 'font-sans';
}
