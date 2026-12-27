/**
 * Every text of a part in the course language as numbered lines, for the reader that looks only for wrong forms. The
 * solver sees an exercise without its answers and never sees the card or the dialogue, so without this nobody has
 * read them. The wrong answers are not in here: they are meant to be wrong.
 */
import type { Lang } from '#app/lib/lang';
import { expand } from '#app/lib/tutor/check/expand';
import { GAP_MARK } from '#app/lib/tutor/types';
import type { ItemDraft, PartDraft, ReadingDraft } from './draft';
import type { FormDoubt } from './forms/turkish';

export const SHELVES = ['rule', 'table', 'words', 'exercises', 'dialogue'] as const;
export type Shelf = (typeof SHELVES)[number];

/** One text as a learner reads it: an answer stands in its sentence, and the bars are gone. */
export interface ReadLine {
  n: number;
  shelf: Shelf;
  text: string;
  /** The exercises that show it. */
  items: string[];
  /** The texts of the card and the dialogue that say it, with their bars, and what each one means. */
  cards: { text: string; meaning: string }[];
}

/** The stored form of an exercise has its one right option in a list, so both forms are read through this. */
export interface ReadItem {
  id: string;
  /** null: the answer is the whole sentence. */
  sentence: string | null;
  answers: readonly string[];
  before: string | null;
}

export function readItemOf(id: string, item: ItemDraft): ReadItem {
  const right = item.type === 'choose' ? [item.answer] : item.answers;
  return {
    id,
    sentence: item.type === 'gap' || item.type === 'choose' ? item.sentence : null,
    answers: [...right, ...item.other.map(({ answer }) => answer)],
    before: item.before?.text ?? null,
  };
}

/** What stands around the exercises of a part. */
export type Card = Pick<PartDraft, 'rule' | 'mistakes' | 'words' | 'dialogue'>;

export interface LinesInput {
  /** null: only the exercises. */
  card: Card | null;
  items: readonly ReadItem[];
  lang: Lang;
}

interface Found {
  shelf: Shelf;
  text: string;
  item?: string;
  card?: ReadLine['cards'][number];
}

/** The marks of the rule card. The screen shows none of them. */
const MARKS = /[|{}]/gu;
const BRACED = /\{([^{}]+)\}/gu;

/** Forms in braces inside an explanation. An ending alone, such as "-de", is no form that one can read. */
function bracedForms(texts: readonly string[]): string[] {
  return texts.flatMap((text) => [...text.matchAll(BRACED)].map(([, form = '']) => form)).filter((form) => !/^\s*[-–]|[-–]\s*$/u.test(form));
}

const shown = (shelf: Shelf, text: string, meaning = ''): Found => ({ shelf, text, card: { text, meaning } });

function cardTexts({ rule, mistakes, words, dialogue }: Card): Found[] {
  const { short, body, table, examples, mixUp } = rule;
  const sides = mixUp === null ? [] : [mixUp.one, mixUp.other];
  return [
    ...bracedForms([short, body, ...sides.map(({ says }) => says), ...mistakes.map(({ say }) => say)]).map((form) => shown('rule', form)),
    ...[...examples, ...sides].map(({ target, meaning }) => shown('rule', target, meaning)),
    ...(table?.rows ?? []).flat().map((cell) => shown('table', cell)),
    ...words.map(({ word, meaning }) => shown('words', word, meaning)),
    ...(dialogue?.lines ?? []).map(({ text, meaning }) => shown('dialogue', text, meaning)),
  ];
}

function itemTexts({ id, sentence, answers, before }: ReadItem, lang: Lang): Found[] {
  const said = answers.flatMap((answer) => expand(answer, lang)).map((answer) => sentence?.replace(GAP_MARK, () => answer) ?? answer);
  return [...(before === null ? [] : [before]), ...said].map((text) => ({ shelf: 'exercises', text, item: id }));
}

/** As two texts are compared: without bars, a mark at the end and the capital at the start. */
const bare = (text: string): string => text.replaceAll(MARKS, '').replaceAll(/[.!?…"“”'’\s]+$/gu, '').replace(/^[¿¡"“\s]*\p{L}/u, (start) => start.toLowerCase());

/** The texts of a part, each one once. */
export function linesOf({ card, items, lang }: LinesInput): ReadLine[] {
  const lines = new Map<string, ReadLine>();
  const all = [...(card === null ? [] : cardTexts(card)), ...items.flatMap((item) => itemTexts(item, lang))];
  for (const { shelf, text, item, card: said } of all.toSorted((a, b) => SHELVES.indexOf(a.shelf) - SHELVES.indexOf(b.shelf))) {
    const plain = text.replaceAll(MARKS, '').trim();
    if (!/\p{L}{2}/u.test(plain) || /^[-–]/u.test(plain)) continue;
    const line = lines.get(bare(plain)) ?? { n: lines.size + 1, shelf, text: plain, items: [], cards: [] };
    if (item !== undefined && !line.items.includes(item)) line.items.push(item);
    if (said !== undefined && !line.cards.some((known) => known.text === text)) line.cards.push(said);
    lines.set(bare(plain), line);
  }
  return [...lines.values()];
}

/** A text of the card or the dialogue that somebody spoke against, for the ruling. */
export interface TextDoubt {
  n: number;
  shelf: Shelf;
  /** With its bars, as the writer wrote it. */
  text: string;
  meaning: string;
  found: string;
}

export interface Findings {
  /** What speaks against an exercise, by its id. */
  items: ReadonlyMap<string, string[]>;
  texts: TextDoubt[];
}

export const NOTHING_FOUND: Findings = { items: new Map(), texts: [] };

export interface FindingsInput {
  lines: readonly ReadLine[];
  /** By the text of the line. */
  forms: ReadonlyMap<string, readonly FormDoubt[]>;
  marked: ReadingDraft['wrong'];
}

/** What code and the reader found, at the exercise or the text that it is about. */
export function findingsOf({ lines, forms, marked }: FindingsInput): Findings {
  const items = new Map<string, string[]>();
  const texts: TextDoubt[] = [];
  for (const { n, shelf, text, items: ids, cards } of lines) {
    const byCode = (forms.get(text) ?? []).map(({ word, right }) => `a program calls "${word}" in "${text}" probably wrong and expects "${right}"`);
    // A reader that returns the line as it was has found nothing.
    const byReader = marked.filter((mark) => mark.n === n && bare(mark.right) !== bare(text)).map(({ right, why }) => `a reader marks "${text}" as wrong: ${why} Right would be "${right}"`);
    const found = [...byCode, ...byReader];
    if (found.length === 0) continue;
    for (const id of ids) items.set(id, [...(items.get(id) ?? []), ...found]);
    for (const card of cards) texts.push({ n: texts.length + 1, shelf, ...card, found: found.join('. ') });
  }
  return { items, texts };
}

/** The part with the texts of its card and its dialogue as they were ruled. The same text stands in more than one place. */
export function withTexts<Part extends Card>(part: Part, ruled: ReadonlyMap<string, string>): Part {
  const now = (text: string): string => ruled.get(text) ?? text;
  const explained = (text: string): string => text.replaceAll(BRACED, (_whole, form: string) => `{${now(form)}}`);
  const { rule, mistakes, words, dialogue } = part;
  const side = ({ target, meaning, says }: NonNullable<Card['rule']['mixUp']>['one']) => ({ target: now(target), meaning, says: explained(says) });
  return {
    ...part,
    rule: {
      short: explained(rule.short),
      body: explained(rule.body),
      table: rule.table === null ? null : { head: rule.table.head, rows: rule.table.rows.map((row) => row.map(now)) },
      examples: rule.examples.map(({ target, meaning }) => ({ target: now(target), meaning })),
      mixUp: rule.mixUp === null ? null : { one: side(rule.mixUp.one), other: side(rule.mixUp.other) },
    },
    mistakes: mistakes.map(({ id, say }) => ({ id, say: explained(say) })),
    words: words.map(({ word, meaning }) => ({ word: now(word), meaning })),
    dialogue: dialogue === null ? null : { ...dialogue, lines: dialogue.lines.map(({ who, text, meaning }) => ({ who, text: now(text), meaning })) },
  };
}
