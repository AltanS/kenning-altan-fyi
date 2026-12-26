import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import type { Lang } from '#app/lib/lang';
import { expand } from '#app/lib/tutor/check/expand';
import type { ResolveAnswerMode } from '#app/lib/tutor/types';

/**
 * The stems to try, the longest first. A Turkish verb loses -mek or -mak. Some nouns end the same way
 * (ekmek, bread): their softened forms (ekmeği) give them away, and then nothing is cut.
 */
function stemsOf({ word, keys, lang }: { word: string; keys: readonly string[]; lang: Lang }): string[] {
  if (lang !== 'tr' || !/m[ae]k$/u.test(word)) return [word];
  const softened = `${lowerCaseFor(word, lang).slice(0, -1)}ğ`;
  if (keys.some((key) => key.startsWith(softened))) return [word];
  return [word, word.slice(0, -3)];
}

/** 'ending' when every accepted answer starts with the stem and goes on. Then the stem is printed. */
export const resolveAnswerMode: ResolveAnswerMode = (item, lang) => {
  const word = item.type === 'gap' ? item.cue : item.lemma;
  const written = item.accepted.flatMap((pattern) => expand(pattern, lang));
  const [model] = written;
  if (item.whole === true || word === undefined || model === undefined) return { mode: 'whole' };
  const keys = written.map((key) => lowerCaseFor(key, lang));
  const stem = stemsOf({ word, keys, lang }).find((candidate) => {
    const start = lowerCaseFor(candidate, lang);
    return start !== '' && keys.every((key) => key.length > start.length && key.startsWith(start));
  });
  // Printed as the answer writes it, so a gap at the start of a sentence keeps its capital.
  return stem === undefined ? { mode: 'whole' } : { mode: 'ending', stem: model.slice(0, stem.length) };
};
