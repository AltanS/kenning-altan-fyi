/** Finds the phrase of a learner in a new sentence, so that an example which lost it is not shown. */
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import { plain, type Lang } from '#app/lib/lang';

/** Endings change, so a long word is asked for by its start. */
const STEM_LETTERS = 3;
const ARTICLE = /^(?:the|a|an|to|der|die|das|ein|eine|el|la|los|las|un|una|bir) (?=.)/iu;

const wordsIn = (text: string): string[] => text.replace(ARTICLE, '').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

function startOf(word: string): string {
  return word.length <= STEM_LETTERS ? word : word.slice(0, Math.max(STEM_LETTERS, word.length - 2));
}

export function phrasePattern({ phrase, lang, lexicon }: { phrase: string; lang: Lang; lexicon: Lexicon | null }): RegExp {
  const listed = lexicon?.words(phrase, lang)[0]?.concept.words[lang];
  // A listed word brings its irregular forms, which no start of a word finds.
  const forms = listed === undefined ? [] : Object.values(listed.forms).map(plain);
  const start = wordsIn(phrase)
    .map((word) => startOf(word) + '\\p{L}*')
    .join('(?:\\P{L}+\\p{L}+)*?\\P{L}+');
  const written = forms.map((form) => wordsIn(form).join('\\P{L}+')).filter((form) => form !== '');
  return new RegExp('(?<!\\p{L})(?:' + [start, ...written].join('|') + ')', 'iu');
}
