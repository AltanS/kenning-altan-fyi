/**
 * The phrasebook: a typed sentence finds one answer, and the two registers stand in order. A finding is on
 * the phrase, so the pack leaves that phrase out. LanguageTool and Zemberek read the texts in their own checks.
 */
import { LANGS, type Lang } from '#app/lib/lang';
import type { Phrase } from '#app/lib/dictionary/contracts';
import { normalise } from '../engine';
import type { Corpus } from '../load';
import { collector, type Finding, type Say } from '../report';

interface Placed {
  phrase: Phrase;
  say: Say;
  isTarget: boolean;
}

/** Everything a learner may type to find the phrase: what is shown, and the other ways to say it. */
export function phraseTexts(phrase: Phrase, lang: Lang): string[] {
  return [...phrase.texts[lang].map((entry) => entry.text), ...(phrase.also?.[lang] ?? [])];
}

export function checkPhrases(corpus: Corpus, into: Finding[]): void {
  const placed = corpus.phrases.flatMap(({ file, value, isTarget }) => {
    const say = collector('schema', file, into);
    return value.map((phrase) => ({ phrase, say, isTarget }));
  });
  checkIds(placed);
  for (const { phrase, say, isTarget } of placed) {
    if (!isTarget) continue;
    for (const lang of LANGS) {
      checkRegisters(phrase, lang, say);
      checkAlso(phrase, lang, say);
    }
  }
  for (const lang of LANGS) checkOneAnswer(placed, lang);
}

function checkIds(placed: readonly Placed[]): void {
  const seen = new Set<string>();
  // Context files first, so that the finding lands on the file that is being checked.
  for (const { phrase, say, isTarget } of placed.toSorted((a, b) => Number(a.isTarget) - Number(b.isTarget))) {
    if (isTarget && seen.has(phrase.id)) say(phrase.id, 'phrase id used twice');
    seen.add(phrase.id);
  }
}

function checkRegisters(phrase: Phrase, lang: Lang, say: Say): void {
  const texts = phrase.texts[lang];
  if (texts.length < 2) return;
  if (texts[0]?.register === 'informal' && texts[1]?.register === 'formal') return;
  say(phrase.id, `two texts in ${lang} are an informal one and then a formal one`);
}

function checkAlso(phrase: Phrase, lang: Lang, say: Say): void {
  const shown = new Set(phrase.texts[lang].map((entry) => normalise(entry.text, lang)));
  for (const text of phrase.also?.[lang] ?? []) {
    if (shown.has(normalise(text, lang))) say(phrase.id, `also.${lang} repeats a shown text: ${text}`);
  }
}

function answers(phrase: Phrase, lang: Lang): string {
  return JSON.stringify(phrase.texts[lang].map((entry) => [entry.text, entry.register]));
}

function sameAnswers(a: Phrase, b: Phrase, typed: Lang): boolean {
  return LANGS.filter((lang) => lang !== typed).every((lang) => answers(a, lang) === answers(b, lang));
}

/** Two phrases may share a typed sentence only when every other language then shows the same. */
function checkOneAnswer(placed: readonly Placed[], lang: Lang): void {
  const byTyped = new Map<string, Placed[]>();
  for (const entry of placed) {
    for (const key of new Set(phraseTexts(entry.phrase, lang).map((text) => normalise(text, lang)))) {
      byTyped.set(key, [...(byTyped.get(key) ?? []), entry]);
    }
  }
  for (const [typed, found] of byTyped) {
    for (const { phrase, say, isTarget } of found) {
      if (!isTarget) continue;
      const rival = found.find((other) => other.phrase !== phrase && !sameAnswers(phrase, other.phrase, lang));
      if (rival !== undefined) say(phrase.id, `"${typed}" in ${lang} also finds ${rival.phrase.id}, which answers differently`);
    }
  }
}
