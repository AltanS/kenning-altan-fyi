/**
 * What code can suspect in a Turkish text: endings that do not follow their word, a question particle that does not,
 * and the particle behind an ending that has to come after it. Only a suspicion. A loan word or a name can take
 * other endings than its letters say, and code knows only those of the word list.
 */
import { endingsAfter, rightWord, stemOf, type Stem } from './turkish-endings';
import type { FormCheckInput } from './form-check';

type Kind = 'noun' | 'verb';

/** One word of a text that is probably wrong, and what it probably has to be. */
export interface FormDoubt {
  word: string;
  right: string;
}

/** They end in a back vowel and take front endings. The word list has some of them, and learners read all of them. */
const FRONT_LOANS = new Set(
  'alkol gol rol hal kalp harf dikkat hayal ihtimal kontrol petrol meşgul usul sual hol mol santral terminal festival general amiral mareşal hakikat seyahat kabahat cemaat itaat ziraat sürat kanaat sadakat şefkat refakat liyakat menfaat felaket istiklal ihlal ihmal iptal istikbal ideal normal sosyal liberal orijinal kristal protokol sembol parasol mentol futbol idrak iştirak emlak helal ithal'.split(' '),
);
/** Endings that no plain word happens to end in, so the word before them does not have to be known. */
const OPEN = [
  { kind: 'verb', starts: /y?[ae]bil(?=[ıiuüdmseay]|$)/gu },
  { kind: 'verb', starts: /y?[ae]c[ae][kğ]/gu },
  { kind: 'verb', starts: /[ıiuü]yor/gu },
  { kind: 'verb', starts: /m[ıiuü]ş/gu },
  { kind: 'noun', starts: /l[ae]r/gu },
] as const satisfies readonly { kind: Kind; starts: RegExp }[];

/** Very common words that look like a short word with an ending. */
const PLAIN = ['artık', 'insan'];
/** What a last letter becomes before a vowel. */
const SOFTER = new Map([['t', 'd'], ['p', 'b'], ['ç', 'c'], ['k', 'ğg']]);
/** An ending with a hyphen before it is no word. */
const WORD = /(?<![\p{L}\p{N}-])\p{L}+(?:['’ʼ]\p{L}+)?(?![\p{L}-])/gu;
const APOSTROPHE = /['’ʼ]/u;
const PARTICLE = /^(?!müdür$)m[ıiuü](?:y[ıiuü][mz]|s[ıiuü]n(?:[ıiuü]z)?|yd[ıiuü].*|ym[ıiuü]ş.*|d[ıiuü]r)?$/u;
/**
 * What stands behind the question particle and not before it: "evde miymiş", "gelebilir misin". Only a plain verb has
 * its -di and its -miş before it, "geldi mi", so each row says after which endings its own one comes too early.
 */
const EARLY = [
  { early: /(?<=[dt][ae]|m[ae]l[ıi])ym[ıiuü]ş$|(?<=[ıiuü]yor|[ae]c[ae]k|[ae]bilir|değil)m[ıiuü]ş$/u, endings: ['mI', '(y)mIş'] },
  { early: /(?<=[dt][ae]|m[ae]l[ıi])yd[ıiuü]$|(?<=[ıiuü]yor|[ae]c[ae]k|[ae]bilir|değil)[dt][ıiuü]$/u, endings: ['mI', '(y)DI'] },
  { early: /(?<=[ıiuü]yor|[ae]c[ae]k|[ae]bilir|m[ıiuü]ş)s[ıiuü]n$/u, endings: ['mI', 'sIn'] },
  { early: /(?<=[ıiuü]yor|[ae]c[ae]k|[ae]bilir|m[ıiuü]ş)s[ıiuü]n[ıiuü]z$/u, endings: ['mI', 'sInIz'] },
  { early: /(?<=[ıiuü]yor|[ae]bilir)[ıiuü]m$/u, endings: ['mI', '(y)Im'] },
  { early: /(?<=[ıiuü]yor|[ae]bilir)[ıiuü]z$/u, endings: ['mI', '(y)Iz'] },
] as const;
/** The question particle written onto its word. */
const JOINED = /^(.*(?:[ıiuü]yor|[ae]c[ae]k|[ae]bilir|değil))(m[ıiuü](?:[ys].*)?)$/u;
/** The last vowel of the word is said higher before -yor, and written so: "gelemiyorum". */
const LOW_BEFORE_YOR = /^(.*[aeıioöuü].*)[ae](yor.*)$/u;

interface Lexeme {
  stem: Stem;
  kinds: Kind[];
  /** From the word list. A base word that only the course has can be wrong itself. */
  isListed: boolean;
  /** What stands before a vowel instead: "gid" of "gitmek", "kitab" of "kitap". By kind, because "et" is meat and also "do". */
  soft: Partial<Record<Kind, Stem>>;
}

export interface TurkishWords {
  stems: ReadonlyMap<string, Lexeme>;
  /** Forms that the word list has as they are. */
  right: ReadonlySet<string>;
  /** Written with their capital. A name with an ending has an apostrophe, and the ending is looked at. */
  names: ReadonlySet<string>;
}

const lower = (text: string): string => text.toLocaleLowerCase('tr');

/** The vowel that the endings of a noun follow, read off a form that has one: "saat|ler|". */
function heardVowel(forms: readonly string[]): string | null {
  const [, plural = ''] = forms.map((form) => /^[^|]+\|(l[ae]r)\|$/u.exec(form)).find((found) => found !== null) ?? [];
  if (plural === '') return null;
  return plural === 'ler' ? 'e' : 'a';
}

/** The word with the vowel that is heard: its own, but in the front for a loan such as "saat" or "alkol". */
function heardStem(text: string, isFront: boolean): Stem | null {
  const stem = stemOf(text);
  if (stem === null || !isFront || !/[aıou]/u.test(stem.vowel)) return stem;
  return { text, vowel: /[ou]/u.test(stem.vowel) ? 'ö' : 'e' };
}

/** What stands before a bar inside a word: "ev" in "Ev|de|yim." Every second bar closes, and what follows that one is no start of a word. */
function barredStems(line: string): string[] {
  const pieces = line.split('|');
  return pieces.flatMap((piece, at) => {
    if (at % 2 === 1 || !/^\p{L}/u.test(pieces[at + 1] ?? '')) return [];
    const stem = (at === 0 ? /(?<!\p{L})\p{L}{2,}$/u : /(?<=\P{L})\p{L}{2,}$/u).exec(piece)?.[0];
    // Letters that go back to the bar before are the rest of a word.
    return stem === undefined || (at > 0 && stem.length === piece.length) ? [] : [stem];
  });
}

/** From the word list, the base words that stand as hints in the part, and what stands before a bar in its examples. */
export function turkishWords({ listed, lemmas, barred, names }: Omit<FormCheckInput, 'lang'>): TurkishWords {
  const stems = new Map<string, Lexeme>();
  const right = new Set(PLAIN);
  const add = (text: string, { kind, isFront = false, isListed = false }: { kind: Kind; isFront?: boolean; isListed?: boolean }): void => {
    const known = stems.get(text);
    const stem = heardStem(text, isFront || FRONT_LOANS.has(text));
    // One letter is the start of too many words.
    if (stem === null || text.length < 2) return;
    if (known === undefined) stems.set(text, { stem, kinds: [kind], isListed, soft: {} });
    if (known !== undefined && !known.kinds.includes(kind)) known.kinds.push(kind);
  };
  const soften = (text: string, forms: readonly string[], kind: Kind): void => {
    const known = stems.get(text);
    const soft = forms.map((form) => form.split('|')[0] ?? '').find((form) => form.length === text.length && SOFTER.get(text.slice(-1))?.includes(form.slice(-1)) === true && form.startsWith(text.slice(0, -1)));
    const stem = soft === undefined ? undefined : stems.get(soft)?.stem;
    if (known !== undefined && stem !== undefined) known.soft[kind] = stem;
  };
  const addLemma = (lemma: string, forms: readonly string[], kind: Kind | null): void => {
    const isListed = kind !== null;
    const verb = /^(.+)m[ae]k$/u.exec(lemma)?.[1];
    if (kind !== 'noun' && verb !== undefined) {
      for (const text of [verb, ...forms.map((form) => form.split('|')[0] ?? '')]) add(text, { kind: 'verb', isListed });
      soften(verb, forms, 'verb');
      return;
    }
    if (lemma.includes(' ')) return;
    const isFront = heardVowel(forms) === 'e';
    for (const text of [lemma, ...forms.map((form) => form.split('|')[0] ?? '')]) add(text, { kind: 'noun', isFront, isListed });
    soften(lemma, forms, 'noun');
  };
  for (const { kind, lemma, also, forms } of listed) {
    // A short word such as "de" is the start of too many others.
    if (kind !== 'other' || lemma.length > 2) addLemma(lower(lemma), forms.map(lower), kind === 'verb' ? 'verb' : 'noun');
    for (const form of [lemma, ...also, ...forms]) right.add(lower(form.replaceAll('|', '')));
  }
  for (const lemma of lemmas) addLemma(lower(lemma.trim()), [], null);
  for (const text of barred.flatMap((line) => barredStems(lower(line)))) {
    add(text, { kind: 'noun' });
    add(text, { kind: 'verb' });
  }
  return { stems, right, names };
}

/** undefined: no ending of it can be read. null: it is right. */
function byKnownStem(word: string, { stems }: TurkishWords): string | null | undefined {
  let found: string | undefined;
  for (let length = word.length; length >= 2; length -= 1) {
    const known = stems.get(word.slice(0, length));
    if (known === undefined || (length === word.length && !known.isListed)) continue;
    const rest = word.slice(length);
    const isBeforeVowel = /^[aeıioöuü]/u.test(rest);
    const rights = known.kinds.map((kind) => {
      const soft = isBeforeVowel ? known.soft[kind] : undefined;
      const right = rightWord(soft ?? known.stem, rest, [kind]);
      return right === null && soft !== undefined ? `${soft.text}${rest}` : right;
    });
    if (rights.includes(null)) return null;
    // Of a noun and a verb, the reading that changes less.
    found ??= rights.filter((right) => right !== undefined && right !== null).toSorted((a, b) => Math.abs(a.length - word.length) - Math.abs(b.length - word.length))[0];
  }
  return found;
}

function byOpenEnding(word: string): string | null {
  const found: string[] = [];
  for (const { kind, starts } of OPEN) {
    for (const { index } of word.matchAll(starts)) {
      const text = word.slice(0, index);
      const stem = heardStem(text, FRONT_LOANS.has(text));
      if (stem === null || index < 2) continue;
      const right = rightWord(stem, word.slice(index), [kind]);
      if (right === null) return null;
      if (right !== undefined) found.push(right);
    }
  }
  return found[0] ?? null;
}

function rightForm(word: string, words: TurkishWords): string | null {
  if (APOSTROPHE.test(word) || words.right.has(word)) return null;
  const [, stem = '', rest = ''] = LOW_BEFORE_YOR.exec(word) ?? [];
  const [, asked = '', particle = ''] = JOINED.exec(word) ?? [];
  if (particle !== '') return `${asked} ${particle}`;
  if (rest !== '') return `${stem}${endingsAfter(stemOf(stem) ?? { text: stem, vowel: 'e' }, ['I'])}${rest}`;
  const known = byKnownStem(word, words);
  return known === undefined ? byOpenEnding(word) : known;
}

/** A name with its ending behind the apostrophe. */
function rightName(token: string): string | null {
  const [name = '', ending = ''] = token.split(APOSTROPHE);
  const stem = stemOf(lower(name));
  if (ending === '' || stem === null) return null;
  const right = rightWord(stem, lower(ending), ['noun']);
  return right === null || right === undefined ? null : `${name}'${right.slice(stem.text.length)}`;
}

/** The last vowel that a separate particle follows. */
function vowelBefore(word: string, { stems }: TurkishWords): string | null {
  const known = stems.get(word)?.stem ?? heardStem(word, FRONT_LOANS.has(word));
  return known?.vowel ?? null;
}

/** "mi" and "de" are words of their own and still follow the vowel before them. */
function rightParticle(word: string, before: string, words: TurkishWords): string | null {
  const vowel = vowelBefore(before, words);
  if (vowel === null) return null;
  const stem = { text: before, vowel };
  if (word === 'de' || word === 'da') {
    const right = /[aıou]/u.test(vowel) ? 'da' : 'de';
    return right === word ? null : right;
  }
  if (!PARTICLE.test(word)) return null;
  // Twice in a row: "binebilir misin misin".
  if (PARTICLE.test(before)) return '';
  return rightWord(stem, word, ['particle'])?.slice(before.length) ?? null;
}

/** "evdeymiş mi" is heard, and grammars have "evde miymiş". */
function particleInPlace(word: string, previous: string, words: TurkishWords): string | null {
  if (!/^m[ıiuü]$/u.test(word)) return null;
  const before = lower(previous);
  const row = EARLY.find(({ early }) => early.test(before));
  const at = row?.early.exec(before)?.index ?? nounBefore(before, words)?.length;
  if (at === undefined) return null;
  const vowel = vowelBefore(before.slice(0, at), words);
  const endings = row?.endings ?? ['mI', before.endsWith('ş') ? '(y)mIş' : '(y)DI'];
  return vowel === null ? null : `${previous.slice(0, at)} ${endingsAfter({ text: '', vowel }, endings)}`;
}

/** A noun with "to be" behind it, such as "hastaymış". Short ones are left out, because they can be verbs too: "yazmış". */
function nounBefore(word: string, { stems }: TurkishWords): string | null {
  for (let length = word.length - 2; length >= 4; length -= 1) {
    const known = stems.get(word.slice(0, length));
    if (known === undefined || known.kinds.includes('verb')) continue;
    const rest = word.slice(length);
    if (rest === endingsAfter(known.stem, ['(y)mIş']) || rest === endingsAfter(known.stem, ['(y)DI'])) return known.stem.text;
  }
  return null;
}

/** A verb with an ending that no name has: "çalabiliyorum". */
export function isTurkishVerb(word: string, { stems }: TurkishWords): boolean {
  return Array.from({ length: Math.max(0, word.length - 4) }, (_none, at) => at + 2).some((length) => {
    const known = stems.get(word.slice(0, length));
    return known !== undefined && known.kinds.includes('verb') && /^(?:m[ıiuü]yor|[ıiuü]yor|y?[ae]bil|y?[ae]m[ae]|y?[ae]m[ıiuü]yor|y?[ae]c[ae])/u.test(word.slice(length)) && rightWord(known.stem, word.slice(length), ['verb']) !== undefined;
  });
}

export function turkishDoubts(text: string, words: TurkishWords): FormDoubt[] {
  const doubts: FormDoubt[] = [];
  const tokens = [...text.matchAll(WORD)];
  for (const [at, { 0: token, index }] of tokens.entries()) {
    const word = lower(token);
    const last = tokens[at - 1];
    // A mark between two words parts them.
    const isNext = last !== undefined && text.slice(last.index + last[0].length, index).trim() === '';
    const previous = isNext ? last[0] : '';
    const before = lower(previous).replaceAll(/['’ʼ]/gu, '');
    if (/[âîû]/u.test(word)) continue;
    const inPlace = particleInPlace(word, previous, words);
    if (inPlace !== null) {
      doubts.push({ word: `${previous} ${token}`, right: inPlace });
      continue;
    }
    const particle = before === '' ? null : rightParticle(word, before, words);
    if (particle !== null) doubts.push({ word: `${previous} ${token}`, right: `${previous} ${particle}`.trim() });
    if (particle !== null || PARTICLE.test(word)) continue;
    const right = words.names.has(token) ? null : (rightName(token) ?? rightForm(word, words));
    if (right !== null) doubts.push({ word: token, right: /^\p{Lu}/u.test(token) ? right.replace(/^./u, (letter) => letter.toLocaleUpperCase('tr')) : right });
  }
  return doubts;
}
