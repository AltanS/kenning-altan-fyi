/** Every model text passes one of these before a screen sees it. All pure. */
import type { GuardFailure, GuardResult } from '#app/lib/ai/contracts';
import { detectLanguage } from '#app/lib/ai/detect';
import type { Lang } from '#app/lib/lang';

const fail = (failure: GuardFailure): GuardResult => ({ ok: false, failure });
const pass = (text: string): GuardResult => ({ ok: true, text });

export const THINK_TAGS = /<\/?think>|<\|?channel\|?>/i;
export const MARKS = /[*_#[\]<>{}|]|https?:|\p{Extended_Pictographic}/u;
/** A heading, a bullet, or a label in front of the answer. */
const NOTES = /^\s*(\*\*|#|[-*]\s)|(?<!\p{L})(Übersetzung|Çeviri|Translation|Note|Hinweis|Not)\s*:/mu;

const TWO_VERSIONS = /\s\/\s/u;

function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

function normalise(text: string): string {
  return text.normalize('NFC').replace(/İ/g, 'i').replace(/[’‘]/g, "'").replace(/[“”„]/g, '"').toLowerCase();
}

export function wordsOf(text: string): string[] {
  return normalise(text).match(/[\p{L}\p{N}']+/gu) ?? [];
}

function numbersIn(text: string): string[] {
  return text.match(/\d+/g) ?? [];
}

function isOtherLanguage(text: string, expected: Lang, margin: number): boolean {
  const found = detectLanguage(text);
  return found.sure && found.margin >= margin && found.lang !== expected;
}

/**
 * Below this many characters a ratio says nothing: "Er" is rightly "O" and "Nö" is rightly "Hayır". So a short
 * source has no lower limit, and the upper limit is a fixed length that holds every ordinary short phrase and
 * still stops a model that starts to explain.
 */
const SHORT_SOURCE = 12;
const SHORT_LIMIT = 30;
const MIN_RATIO = 0.35;
const MAX_RATIO = 2.6;
const LANGUAGE_MARGIN = 3;

export function hasWrongLength(source: string, text: string): boolean {
  if (source.length < SHORT_SOURCE) return text.length > SHORT_LIMIT;
  const ratio = text.length / source.length;
  return ratio < MIN_RATIO || ratio > MAX_RATIO;
}

/**
 * "Çok işim var. *(or: ...)*" and "**çok** soğuk": a small model writes a second version, a remark or stars around a
 * translation that is good. What stands in brackets or stars and is not in the source goes, and the rest is checked.
 */
function withoutAdditions(text: string, source: string): string {
  const bare = source.includes('(') ? text : text.replaceAll(/\s*\*{0,2}\([^()]*\)\*{0,2}/gu, '');
  return (source.includes('*') ? bare : bare.replaceAll('*', '')).trim();
}

export function checkTranslation({ source, text, to }: { source: string; text: string; to: Lang }): GuardResult {
  const from = source.trim();
  const out = withoutAdditions(text, from);
  if (out === '') return fail('empty');
  if (THINK_TAGS.test(out) && !THINK_TAGS.test(from)) return fail('think-tags');
  const hasNewBreak = out.includes('\n\n') && !from.includes('\n');
  // "Yeni doktor musunuz? / Yeni doktor musun?": two versions, and nobody says which one is meant.
  const isNew = (sign: RegExp): boolean => sign.test(out) && !sign.test(from);
  if (hasNewBreak || isNew(NOTES) || isNew(TWO_VERSIONS)) return fail('markup');
  if (hasWrongLength(from, out)) return fail('length-ratio');
  const digits = (value: string) =>
    numbersIn(value)
      .map(Number)
      .toSorted((a, b) => a - b)
      .join();
  if (digits(from) !== digits(out)) return fail('new-number');
  if (isOtherLanguage(out, to, LANGUAGE_MARGIN)) return fail('wrong-language');
  return pass(out);
}

/**
 * The places of one side of a part in its sentence: whole words, in order, on words that no earlier part used.
 * "..." marks a split verb. The tightest match wins. null when the side does not stand there.
 */
export function placeOf(side: string, words: string[], used: Set<number>): number[] | null {
  const wanted = side.split('...').flatMap(wordsOf);
  let best: number[] | null = null;
  for (let start = 0; start < words.length; start += 1) {
    if (words[start] !== wanted[0] || used.has(start)) continue;
    const found = [start];
    for (let next = start + 1; next < words.length && found.length < wanted.length; next += 1) {
      if (words[next] === wanted[found.length] && !used.has(next)) found.push(next);
    }
    if (found.length !== wanted.length) continue;
    if (best === null || found[found.length - 1] - start < best[best.length - 1] - best[0]) best = found;
  }
  return best;
}

const MIN_PARTS = 2;
const MIN_COVER = 0.5;

/** The lines "part = part" that stand in both sentences, in the order of the sentence. */
export function matchedParts(opts: { answer: string; sentence: string; translation: string }): GuardResult {
  const sentence = wordsOf(opts.sentence);
  const translation = wordsOf(opts.translation);
  const usedSentence = new Set<number>();
  const usedTranslation = new Set<number>();
  const parts: { start: number; line: string }[] = [];
  for (const line of linesOf(opts.answer)) {
    const sides = line.split('=').map((side) => side.trim());
    // Ruling L3-13: a part with an empty or missing side says that the model lost its way, so nothing of it is shown.
    if (sides.length < 2 || sides.some((side) => wordsOf(side).length === 0)) return fail('empty');
    if (sides.length > 2) continue;
    const here = placeOf(sides[0], sentence, usedSentence);
    const there = placeOf(sides[1], translation, usedTranslation);
    if (here === null || there === null) continue;
    for (const place of here) usedSentence.add(place);
    for (const place of there) usedTranslation.add(place);
    parts.push({ start: here[0], line: `${sides[0]} = ${sides[1]}` });
  }
  if (parts.length < MIN_PARTS) return fail('not-in-sentence');
  if (usedSentence.size < sentence.length * MIN_COVER) return fail('not-in-sentence');
  return pass(
    parts
      .toSorted((a, b) => a.start - b.start)
      .map((part) => part.line)
      .join('\n'),
  );
}

const MAX_EXAMPLE_WORDS = 14;

function exampleFailure(line: string, lang: Lang, phrase: RegExp, seen: Set<string>): GuardFailure | null {
  if (seen.has(wordsOf(line).join(' '))) return 'repeat';
  if (THINK_TAGS.test(line)) return 'think-tags';
  if (!phrase.test(line)) return 'not-in-sentence';
  if (isOtherLanguage(line, lang, 0)) return 'wrong-language';
  if (wordsOf(line).length > MAX_EXAMPLE_WORDS) return 'too-long';
  if (MARKS.test(line)) return 'markup';
  return null;
}

/**
 * The new sentences that may be shown, one per line. A bad line is dropped. `phrase` is the pattern of the word
 * list forms, without the g flag. `own` is the sentence of the reader, which is no new example.
 */
export function exampleLines(opts: { answer: string; lang: Lang; phrase: RegExp; own: string }): GuardResult {
  const seen = new Set([wordsOf(opts.own).join(' ')]);
  const good: string[] = [];
  let firstFailure: GuardFailure = 'empty';
  for (const line of linesOf(opts.answer)) {
    const failure = exampleFailure(line, opts.lang, opts.phrase, seen);
    seen.add(wordsOf(line).join(' '));
    if (failure === null) good.push(line);
    if (failure !== null && firstFailure === 'empty') firstFailure = failure;
  }
  if (good.length === 0) return fail(firstFailure);
  return pass(good.join('\n'));
}

/** Words that judge the learner or leave the role. */
const VERDICTS = {
  tr: /(doğru söyle|yanlış|hata|dilbilgisi|yapay zek|dil modeli)/i,
  de: /\b(richtig|falsch|fehler|korrekt|grammatik|als ki|sprachmodell)\b/i,
  en: /\b(correct|incorrect|mistake|grammar|as an ai|language model)\b/i,
  es: /\b(correcto|incorrecto|error|gramática|como ia|modelo de lenguaje)\b/i,
} satisfies Record<Lang, RegExp>;
const MAX_QUESTION_MARKS = 2;

/** The rules that need no knowledge of the scene. The rest is in features/talk/check-line.ts. */
export function talkLine(opts: {
  text: string;
  lang: Lang;
  /** The scene card, with every number the partner may say. */
  card: string;
  /** Every line of the learner so far. */
  said: string[];
}): GuardResult {
  const text = opts.text.trim();
  if (text === '') return fail('empty');
  if (THINK_TAGS.test(text)) return fail('think-tags');
  if (isOtherLanguage(text, opts.lang, 0)) return fail('wrong-language');
  const known = new Set(numbersIn([opts.card, ...opts.said].join(' ')));
  if (numbersIn(text).some((number) => !known.has(number))) return fail('new-number');
  if (VERDICTS[opts.lang].test(text)) return fail('verdict');
  if ((text.match(/\?/g) ?? []).length > MAX_QUESTION_MARKS) return fail('too-long');
  if (MARKS.test(text)) return fail('markup');
  return pass(text);
}
