import type { Lang } from '#app/lib/lang';
import { isLang } from '#app/lib/lang';
import { cardKindOf } from '#app/lib/tutor/types';

/** The learned language of an item key: "w:tr:…", "s:de:…", "c:<concept>:de:p". */
export function langOfKey(itemKey: string): Lang | null {
  const parts = itemKey.split(':');
  const code = (itemKey.startsWith('c:') ? parts.at(-2) : parts[1]) ?? '';
  return isLang(code) ? code : null;
}

const OWN = 'own';

/** The course and the part behind "own:<course id>:<part id>". null for a unit of our courses. */
export function ownPartOf(unitId: string): { courseId: string; partId: string } | null {
  const [kind, courseId = '', ...partId] = unitId.split(':');
  return kind === OWN && partId.length > 0 ? { courseId, partId: partId.join(':') } : null;
}

/** Everything behind the language: the id of a part of an own course has colons in it, "own:<course id>:<part id>". */
export function unitIdOfKey(skillItemKey: string): string {
  const [kind, lang, ...unitId] = skillItemKey.split(':');
  if (kind !== 's' || lang === undefined || unitId.length === 0) throw new Error(`Not a skill key: ${skillItemKey}`);
  return unitId.join(':');
}

/** The unit that an answer was recorded against. null: it was recorded against a word, and a word is in no unit. */
export function recordedUnitId(itemKey: string): string | null {
  return cardKindOf(itemKey) === 'skill' ? unitIdOfKey(itemKey) : null;
}
