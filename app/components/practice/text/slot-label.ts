/**
 * The plain name of a form: "Where to?" for the Turkish dative, "she, not" for a person in a negative.
 * The learner never sees a slot id. The names live in session.json: under `slot` the whole slot, first for one
 * language and then for all, under `tense` the word that follows a person. The present needs none.
 */
import type { TFunction } from 'i18next';

import type { Lang } from '#app/lib/lang';

/** A person that is named by the pronoun of the learned language, with its accents. */
const PRONOUNS = {
  en: { i: 'I', you: 'you', he: 'he', she: 'she', it: 'it', we: 'we', they: 'they' },
  de: { ich: 'ich', du: 'du', er: 'er', wir: 'wir', ihr: 'ihr', sie: 'sie' },
  es: { yo: 'yo', tu: 'tú', el: 'él', nosotros: 'nosotros', vosotros: 'vosotros', ellos: 'ellos' },
  tr: {},
} as const satisfies Record<Lang, Readonly<Record<string, string>>>;

const pronounOf = (part: string, lang: Lang): string =>
  new Map<string, string>(Object.entries(PRONOUNS[lang])).get(part) ?? '';

export interface SlotName {
  /** The person in the learned language, empty when the form has none or the learned language names none. */
  pronoun: string;
  /** What follows it, in the language of the screen. */
  rest: string;
}

export function slotName({ slot, lang, t }: { slot: string; lang: Lang; t: TFunction<'session'> }): SlotName {
  const named = (key: string): string => t(`slot.${key}`, { defaultValue: '' });
  const parts = slot.split('.');
  const key = parts.join('_');
  const whole = named(`${lang}_${key}`) || named(key);
  if (whole !== '') return { pronoun: '', rest: whole };
  const last = parts.at(-1) ?? '';
  const pronoun = pronounOf(last, lang);
  const person = named(last);
  const tense = parts.slice(0, -1).join('_');
  const when = tense === 'pres' ? '' : t(`tense.${tense}`, { defaultValue: '' });
  const isKnown = (pronoun !== '' || person !== '') && (when !== '' || tense === 'pres');
  if (!isKnown) return { pronoun: '', rest: named('other') };
  return { pronoun, rest: `${pronoun === '' ? person : ''}${when === '' ? '' : `, ${when}`}` };
}
