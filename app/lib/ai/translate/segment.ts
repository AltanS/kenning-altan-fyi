/**
 * Text to pieces and back, shared by all engines (design 6.4). A 'keep' piece is copied, an 'mt' piece goes to the
 * engine, and the pieces joined give the text back.
 */
import type { Lang } from '#app/lib/lang';

export type Piece = { kind: 'keep'; text: string } | { kind: 'mt'; text: string };

/** The engines cut or lose long input from about 410 characters (design 6.3). */
export const MAX_PIECE = 300;

/** The segmenter ends a sentence after these, so the next part is joined to it again. */
const ABBREVIATIONS = {
  de: /(?:^|[\s(„"])(?:Dr|Prof|Hr|Fr|Nr|Str|Tel|Bd|Abs|Art|bzw|usw|ca|evtl|ggf|inkl|zzgl|vgl|bspw|sog|St|Mio|Mrd|Std|Min|geb|gest|Jh|\d{1,2})\.$/iu,
  en: /(?:^|[\s(“"])(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|etc|vs|No|approx|dept|est|a\.m|p\.m|e\.g|i\.e)\.$/iu,
  es: /(?:^|[\s(¿¡"])(?:Sr|Sra|Srta|Dr|Dra|Ud|Uds|Vd|Vds|D|Dña|etc|núm|pág|av|avda|c|tel|p\. ?ej)\.$/iu,
  tr: /(?:^|[\s("])(?:Dr|Prof|Doç|Av|Sn|vb|vs|örn|bkz|No|Tel|Cad|Sok|Mah|Apt|yy|\d{1,3})\.$/iu,
} satisfies Record<Lang, RegExp>;
/** One letter and a full stop: "z." before "B.", "d." before "h.", "EE." before "UU.". */
const SINGLE_LETTER = /(?:^|[\s(.])(?:\p{L}|EE)\.$/u;

/** Links, addresses and emoji runs. No sentence ends inside one, and a piece of only these is not translated. */
const UNBREAKABLE =
  /(?:https?:\/\/|www\.)[^\s<>"]+[^\s<>".,;:!?)\]]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*\s?)+/gu;

const LIST_MARK = /^[ \t]*(?:[-*•]|\d{1,2}[.)])[ \t]+|^[ \t]+/u;

/** Where to cut a sentence that is too long: a clause end, else a space, else at the limit. */
function cutIndex(sentence: string): number {
  const window = sentence.slice(0, MAX_PIECE);
  const clause = Math.max(window.lastIndexOf('; '), window.lastIndexOf(': '), window.lastIndexOf(', '));
  if (clause >= MAX_PIECE / 2) return clause + 1;
  const space = window.lastIndexOf(' ');
  if (space >= 1) return space + 1;
  // Never between the two halves of one character.
  const code = window.charCodeAt(MAX_PIECE - 1);
  return code >= 0xd800 && code <= 0xdbff ? MAX_PIECE - 1 : MAX_PIECE;
}

function cut(sentence: string): string[] {
  const parts: string[] = [];
  let rest = sentence;
  while (rest.length > MAX_PIECE) {
    const at = cutIndex(rest);
    parts.push(rest.slice(0, at));
    rest = rest.slice(at);
  }
  return [...parts, rest];
}

function sentences(line: string, lang: Lang): string[] {
  const spans = Array.from(
    line.matchAll(UNBREAKABLE),
    (match) => [match.index, match.index + match[0].length] as const,
  );
  const found: string[] = [];
  for (const { segment, index } of new Intl.Segmenter(lang, { granularity: 'sentence' }).segment(line)) {
    const previous = found.at(-1);
    const insideSpan = spans.some(([start, end]) => index > start && index < end);
    const before = previous?.trimEnd() ?? '';
    const afterAbbreviation = ABBREVIATIONS[lang].test(before) || SINGLE_LETTER.test(before);
    if (previous === undefined || (!insideSpan && !afterAbbreviation)) {
      found.push(segment);
      continue;
    }
    found[found.length - 1] = previous + segment;
  }
  return found.flatMap(cut);
}

/** The white space around a sentence is kept as it is. */
function sentencePieces(sentence: string): Piece[] {
  const body = sentence.trim();
  const start = sentence.length - sentence.trimStart().length;
  const hasWords = /\p{L}/u.test(body.replace(UNBREAKABLE, ''));
  const parts: Piece[] = [
    { kind: 'keep', text: sentence.slice(0, start) },
    { kind: hasWords ? 'mt' : 'keep', text: body },
    { kind: 'keep', text: sentence.slice(start + body.length) },
  ];
  return parts.filter((piece) => piece.text !== '');
}

function linePieces(line: string, lang: Lang): Piece[] {
  if (/^\r?\n$/u.test(line)) return [{ kind: 'keep', text: line }];
  const mark = LIST_MARK.exec(line)?.[0] ?? '';
  const body = sentences(line.slice(mark.length), lang).flatMap(sentencePieces);
  if (mark === '') return body;
  return [{ kind: 'keep', text: mark }, ...body];
}

/** Soft hyphens are removed: they are invisible and break words for the engine. */
export function pieces(text: string, lang: Lang): Piece[] {
  return text
    .replaceAll('\u00AD', '')
    .split(/(\r?\n)/u)
    .filter(Boolean)
    .flatMap((line) => linePieces(line, lang));
}

const EMOJI =
  /\s*(?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:\uFE0F|\u200D|\p{Emoji_Modifier}|\p{Extended_Pictographic}|\p{Regional_Indicator})*/gu;

export interface EnginePiece {
  text: string;
  emoji: string[];
  shout: boolean;
}

/**
 * The engines drop emoji and read capitals badly, so both are taken out here and put back by `fromEngine`.
 * The language matters: Turkish has a dotted and a dotless i.
 */
export function forEngine(piece: string, from: Lang): EnginePiece {
  const emoji = Array.from(piece.matchAll(EMOJI), (match) => match[0].trim());
  const letters = piece.replace(/[^\p{L}]/gu, '');
  const shout = letters.length > 8 && letters === letters.toLocaleUpperCase(from) && /\s/u.test(piece);
  const cased = shout ? piece.toLocaleLowerCase(from) : piece;
  return { text: cased.replace(EMOJI, ''), emoji, shout };
}

/** Subtitles are in the training texts, so Bergamot sometimes starts a Turkish answer like a line of dialogue. */
const DIALOGUE_MARK = /^[-\u2013\u2014]\s+/u;

export function fromEngine(output: string, piece: EnginePiece, to: Lang): string {
  const clean = DIALOGUE_MARK.test(piece.text) ? output : output.replace(DIALOGUE_MARK, '');
  const cased = piece.shout ? clean.toLocaleUpperCase(to) : clean;
  if (piece.emoji.length === 0) return cased;
  return `${cased} ${piece.emoji.join('')}`;
}
