import type { Lang } from '#app/lib/lang';
import { isLang } from '#app/lib/lang';

/** The learned language of an item key: "w:tr:…", "s:de:…", "c:<concept>:de:p". */
export function langOfKey(itemKey: string): Lang | null {
  const parts = itemKey.split(':');
  const code = (itemKey.startsWith('c:') ? parts.at(-2) : parts[1]) ?? '';
  return isLang(code) ? code : null;
}

export function unitIdOfKey(skillItemKey: string): string {
  const unitId = skillItemKey.split(':')[2];
  if (!skillItemKey.startsWith('s:') || unitId === undefined) throw new Error(`Not a skill key: ${skillItemKey}`);
  return unitId;
}
