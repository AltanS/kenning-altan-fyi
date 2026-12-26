import type { Lang } from '#app/lib/lang';
import { isLang } from '#app/lib/lang';

/** The learned language of an item key: "w:tr:…", "s:de:…", "c:<concept>:de:p". */
export function langOfKey(itemKey: string): Lang | null {
  const parts = itemKey.split(':');
  const code = (itemKey.startsWith('c:') ? parts.at(-2) : parts[1]) ?? '';
  return isLang(code) ? code : null;
}

/** Everything behind the language: the id of a part of an own course has colons in it, "own:<course id>:<part id>". */
export function unitIdOfKey(skillItemKey: string): string {
  const [kind, lang, ...unitId] = skillItemKey.split(':');
  if (kind !== 's' || lang === undefined || unitId.length === 0) throw new Error(`Not a skill key: ${skillItemKey}`);
  return unitId.join(':');
}
