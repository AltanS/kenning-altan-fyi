/** What the reader asked for, before anything answers it. */
import type { EngineStatus } from '#app/lib/ai/contracts';
import type { PhraseText } from '#app/lib/dictionary/contracts';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import { directionOf, type Direction, type Pair } from '#app/lib/page/pair';
import type { DetectText } from '#app/lib/page/services';
import { isSingleWord } from '#app/lib/page/tokens';
import type { Lang } from '#app/lib/lang';

/** A longer text is refused and never cut: a cut text would be translated as if it were the whole. */
export const MAX_CHARS = 2000;

export interface PageRequest extends Direction {
  text: string;
  kind: 'word' | 'sentence';
  /** What the phrasebook has for this text, the informal text first. null when it has nothing, or a word has more. */
  written: readonly PhraseText[] | null;
  /** False when the word list alone can answer. Then nothing has to be downloaded for it. */
  needsEngine: boolean;
  /** "Detect" found a language Kenning does not have. Nothing is translated and nothing is kept. */
  isUnknownLanguage?: true;
}

export interface ReadRequestInput {
  text: string;
  pair: Pair;
  ui: Lang;
  lexicon: Lexicon | null;
  detect: DetectText;
}

/** Neither the detector nor the phrasebook takes the text for one of the four languages. */
function isForeign({ text, ui, lexicon, detect }: Omit<ReadRequestInput, 'pair'>): boolean {
  if ((lexicon?.phraseLangs(text) ?? []).length > 0) return false;
  return detect(text, { hits: lexicon?.hits(text) ?? {}, ui }).known === false;
}

/** The language of the text in the box, null while the box is empty or nobody can say. */
export function detectedLanguage({ text, ui, lexicon, detect }: Omit<ReadRequestInput, 'pair'>): Lang | null {
  if (text.trim() === '' || isForeign({ text, ui, lexicon, detect })) return null;
  const spoken = lexicon?.phraseLangs(text) ?? [];
  const [first] = spoken;
  const { lang } = detect(text, { hits: lexicon?.hits(text) ?? {}, ui });
  // A phrase names its language. "No" is a phrase in two, and the detector chooses between them.
  return first === undefined || spoken.includes(lang) ? lang : first;
}

function writtenFor(lexicon: Lexicon | null, text: string, { from, to }: Direction): readonly PhraseText[] | null {
  const texts = lexicon?.phrase(text, from)?.texts[to] ?? [];
  if (texts.length === 0) return null;
  return texts.toSorted((a, b) => Number(a.register === 'formal') - Number(b.register === 'formal'));
}

export function readRequest(input: ReadRequestInput): PageRequest {
  const { pair, ui, lexicon } = input;
  const text = input.text.normalize('NFC').trim();
  // Only "Detect" asks for the language. It reads the phrasebook of all four, and a phone feels that.
  const detected = pair.from === 'detect' ? detectedLanguage({ ...input, text }) : null;
  const direction = directionOf(pair, detected ?? ui, ui);
  if (pair.from === 'detect' && isForeign({ ...input, text })) {
    return { ...direction, text, kind: 'sentence', written: null, needsEngine: false, isUnknownLanguage: true };
  }
  const isWord = (lexicon?.words(text, direction.from).length ?? 0) > 0;
  const phrase = writtenFor(lexicon, text, direction);
  // The word list goes first. "Good morning" is in both, and the card of a word has more: an example and practice.
  // But only the phrasebook knows for whom a text is, so with one text for friends and one for strangers it does.
  const written = isWord && phrase?.length === 1 ? null : phrase;
  // A phrase goes before a form: "Unuttum" is "I forgot", and the form table only leads to "to forget".
  if (written !== null) return { ...direction, text, kind: 'sentence', written, needsEngine: false };
  const isListed = isWord || (lexicon?.forms(text, direction.from).length ?? 0) > 0;
  const kind = isListed || isSingleWord(text) ? 'word' : 'sentence';
  return { ...direction, text, kind, written, needsEngine: !isListed };
}

/** The headword that the word list has for the same text: "sit down" for "Take a seat", "unutmak" for "Unuttum". */
export function listedAs(lexicon: Lexicon, text: string, lang: Lang): string | null {
  const [found] = [...lexicon.words(text, lang), ...lexicon.forms(text, lang)];
  return found?.word.lemma ?? null;
}

export interface ShownCostInput {
  status: EngineStatus | null;
  /** What stands in the box, null while it is empty. */
  request: PageRequest | null;
  /** The word list and the phrasebook are still on their way. */
  isListComing: boolean;
  /** The reader asked for exactly this, and it could not go on without the engine. */
  isHeldUp: boolean;
}

/**
 * The cost that stands above the button. A cost that may not exist sends people away, so it is named only when
 * there is a text and nothing on this device can answer it. A tap without it downloads nothing, it shows the cost.
 * A text over the limit is refused, so nothing is downloaded for it.
 */
export function shownCost({ status, request, isListComing, isHeldUp }: ShownCostInput): EngineStatus | null {
  if (request === null || request.text.length > MAX_CHARS || (isListComing && !isHeldUp)) return null;
  return startsDownload(status, request) ? status : null;
}

/** Whether a tap on the button starts a download. The cost must stand above the button before that tap. */
export function startsDownload(
  status: EngineStatus | null,
  { needsEngine }: Pick<PageRequest, 'needsEngine'>,
): boolean {
  return needsEngine && (status?.state === 'needs-download' || status?.state === 'failed');
}
