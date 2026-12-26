import { LANGS, type Lang } from '#app/lib/lang';

/** "de.a1.08" belongs to German, also while another language is being learned. */
export function langOfUnit(unitId: string): Lang | null {
  return LANGS.find((lang) => unitId.startsWith(`${lang}.`)) ?? null;
}
