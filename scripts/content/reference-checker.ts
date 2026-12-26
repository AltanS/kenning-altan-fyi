/**
 * Port of the answer checker of the engine design (design/O3/ref/check.ts). The tutor owns the real one.
 * The content checks only reach it through ./engine.ts, so switching is one line there.
 */
import { isOpenItem, type CheckContext, type CheckResult, type ExerciseItem, type Slip, type Wrong } from '#app/lib/tutor/types';
import type { Lang } from '#app/lib/lang';

const MAX_VARIANTS = 64;

/**
 * Key pattern: "(x)" is optional, "[a|b]" is a choice, no nesting. Returns every full answer.
 * The first one leaves the optional parts out and takes the first choices. That is the model answer.
 */
export function expand(pattern: string, lang: Lang = 'en'): string[] {
  let out = [''];
  for (const part of pattern.split(/(\([^()]*\)|\[[^[\]]*\])/u)) {
    const options = readOptions(part);
    out = out.flatMap((head) => options.map((option) => head + option));
    if (out.length > MAX_VARIANTS) throw new Error(`More than ${MAX_VARIANTS} variants: ${pattern}`);
  }
  const isSentence = /^[¿¡([]*\p{Lu}/u.test(pattern);
  return out.map((text) => (isSentence ? capitalFirst(tidy(text), lang) : tidy(text)));
}

function readOptions(part: string): string[] {
  const inner = part.slice(1, -1);
  if (part.startsWith('(')) return ['', inner];
  if (part.startsWith('[')) return inner.split('|');
  return [part];
}

function capitalFirst(text: string, lang: Lang): string {
  return text.replace(/\p{L}/u, (letter) => letter.toLocaleUpperCase(lang));
}

function tidy(text: string): string {
  return text.replace(/\s+/gu, ' ').replace(/\s+([.,!?])/gu, '$1').replace(/([¿¡])\s+/gu, '$1').trim();
}

const EN_FULL: [RegExp, string][] = [
  [/\bcan't\b|\bcannot\b/gu, 'can not'], [/\bwon't\b/gu, 'will not'], [/n't\b/gu, ' not'],
  [/\bi'm\b/gu, 'i am'], [/'re\b/gu, ' are'], [/'ve\b/gu, ' have'], [/'ll\b/gu, ' will'],
];

/** Free differences only: form, spaces, quotes, end marks, case by language, German digraphs, English short forms. */
export function normalise(text: string, lang: Lang): string {
  let out = text.normalize('NFC').replace(/[’‘ʼ´`]/gu, "'").replace(/[„“”"«»]/gu, '');
  out = out.replace(/[¿¡!?…;:]/gu, ' ').replace(/[.,](?!\d)/gu, ' ').replace(/\s+/gu, ' ').trim().toLocaleLowerCase(lang);
  if (lang === 'de') return out.replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').replaceAll('ß', 'ss');
  if (lang !== 'en') return out;
  return EN_FULL.reduce((text_, [short, full]) => text_.replace(short, full), out);
}

const LETTERS = {
  en: [],
  de: [['ae', 'a'], ['oe', 'o'], ['ue', 'u']],
  es: [['ñ', 'n']],
  tr: [['ı', 'i'], ['ç', 'c'], ['ğ', 'g'], ['ö', 'o'], ['ş', 's'], ['ü', 'u']],
} satisfies Record<Lang, [string, string][]>;

function bare(text: string, lang: Lang): string {
  const pairs: [string, string][] = LETTERS[lang];
  return pairs.reduce((out, [from, to]) => out.replaceAll(from, to), text);
}

/** Accents, apostrophes, hyphens and spaces. They never decide right or wrong unless the item is strict. */
function unmarked(text: string, lang: Lang): string {
  const spelled = lang === 'en' ? spellEnglish(text) : text;
  const flat = spelled.replace(/['\s-]/gu, '');
  if (lang !== 'es') return flat;
  return flat.replaceAll('á', 'a').replaceAll('é', 'e').replaceAll('í', 'i').replaceAll('ó', 'o').replaceAll('ú', 'u').replaceAll('ü', 'u');
}

function spellEnglish(text: string): string {
  return text
    .replace(/\b(do|does|did|is|are|was|were|has|have|had|could|would|should)nt\b/gu, '$1 not')
    .replace(/\bcant\b/gu, 'can not')
    .replace(/\bim\b/gu, 'i am');
}

/** Turkish: a phone with another keyboard writes a word-initial "i" as "I". Read that capital both ways. */
function readings(typed: string, lang: Lang): string[] {
  const plain = normalise(typed, lang);
  if (lang !== 'tr') return [plain];
  const dotted = normalise(typed.replace(/(^|\s)I(?=\p{Ll})/gu, '$1İ'), lang);
  return dotted === plain ? [plain] : [plain, dotted];
}

/** One insert, delete, swap or change, before the last two letters, in a word of five letters or more. */
export function isOneTypo(typed: string, key: string): boolean {
  if (key.length < 5 || Math.abs(typed.length - key.length) > 1 || typed === key) return false;
  let start = 0;
  while (start < Math.min(typed.length, key.length) && typed[start] === key[start]) start += 1;
  const rests: [string, string][] = [
    [typed.slice(start + 1), key.slice(start + 1)], [typed.slice(start), key.slice(start + 1)], [typed.slice(start + 1), key.slice(start)],
  ];
  const isSwap = typed[start] === key[start + 1] && typed[start + 1] === key[start] && typed.slice(start + 2) === key.slice(start + 2);
  return typed.slice(-2) === key.slice(-2) && (isSwap || rests.some(([a, b]) => a === b));
}

interface CompareOptions {
  lang: Lang;
  strict: boolean;
  allowTypo: boolean;
  knownForms: ReadonlySet<string>;
}

function glue(text: string): string {
  return text.replace(/['\s-]/gu, '');
}

/** null when the two differ in more than a tolerated slip. */
function compare(typed: string, key: string, options: CompareOptions): { slip: Slip | null } | null {
  const { lang, strict, allowTypo, knownForms } = options;
  const target = normalise(key, lang);
  const tries = readings(typed, lang);
  if (tries.includes(target)) return { slip: tries[0] === target ? null : 'mark' };
  const given = tries.at(-1) ?? '';
  if (glue(given) === glue(target)) return { slip: 'mark' };
  if (strict) return null;
  if (unmarked(given, lang) === unmarked(target, lang)) return { slip: 'mark' };

  const givenWords = given.split(' ');
  const targetWords = target.split(' ');
  if (givenWords.length !== targetWords.length) return null;
  const pairs = givenWords
    .map((word, index) => [word, targetWords[index] ?? ''] as const)
    .filter(([word, want]) => unmarked(word, lang) !== unmarked(want, lang));
  if (pairs.some(([word]) => knownForms.has(word))) return null;
  if (pairs.every(([word, want]) => unmarked(bare(word, lang), lang) === unmarked(bare(want, lang), lang))) return { slip: 'letter' };
  const [only] = pairs;
  return allowTypo && pairs.length === 1 && only !== undefined && isOneTypo(...only) ? { slip: 'typo' } : null;
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length] ?? 0;
}

const WEIGHT = { mark: 1, letter: 2, typo: 3 } satisfies Record<Slip, number>;

/** One check for every course item. Order matters: exact key, named wrong answer, tolerated slip, then the rest. */
export function checkItem(item: ExerciseItem, typed: string, context: CheckContext): CheckResult {
  const { lang, knownForms, nudged } = context;
  if (normalise(typed, lang) === '') return { kind: 'nudge', reason: 'empty' };
  const options: CompareOptions = { lang, strict: item.strict === true, allowTypo: item.type === 'translate' && lang !== 'tr', knownForms };
  const keys = item.accepted.flatMap((pattern) => expand(pattern, lang));
  const typedNormal = normalise(typed, lang);
  const closest = keys.toSorted((a, b) => distance(typedNormal, normalise(a, lang)) - distance(typedNormal, normalise(b, lang)))[0] ?? '';

  const hits = keys.flatMap((key) => {
    const hit = compare(typed, key, options);
    return hit === null ? [] : [{ key, slip: hit.slip }];
  });
  const exact = hits.find((hit) => hit.slip === null);
  if (exact !== undefined) return { kind: 'verdict', verdict: { kind: 'correct', slip: null }, closest: exact.key };

  const named = findWrong(item.wrong, typed, options.lang);
  if (named !== null) return { kind: 'verdict', verdict: { kind: 'miss', errorTag: named.tag }, closest };

  const [best] = hits.toSorted((a, b) => WEIGHT[a.slip ?? 'mark'] - WEIGHT[b.slip ?? 'mark']);
  if (best !== undefined) return { kind: 'verdict', verdict: { kind: 'correct', slip: best.slip }, closest: best.key };
  if (isOpenItem(item)) return { kind: 'verdict', verdict: { kind: 'not-checked' }, closest };
  const isNear = item.strict !== true && item.type !== 'choose' && isOneTypo(typedNormal, normalise(closest, lang)) && !knownForms.has(typedNormal);
  if (isNear && !nudged) return { kind: 'nudge', reason: 'near' };
  return { kind: 'verdict', verdict: { kind: 'miss', errorTag: null }, closest };
}

function findWrong(wrong: readonly Wrong[], typed: string, lang: Lang): Wrong | null {
  const given = readings(typed, lang);
  const isSame = (answer: string): boolean => given.includes(normalise(answer, lang));
  return wrong.find((entry) => expand(entry.answer).some(isSame)) ?? null;
}
