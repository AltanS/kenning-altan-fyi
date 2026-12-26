/** What the reader asked for, before anything answers it. */
import type { EngineStatus } from '#app/lib/ai/contracts';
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
  /** False when the word list alone can answer. Then nothing has to be downloaded for it. */
  needsEngine: boolean;
}

export interface ReadRequestInput {
  text: string;
  pair: Pair;
  ui: Lang;
  lexicon: Lexicon | null;
  detect: DetectText;
}

/** The language of the text in the box, null while the box is empty or nobody can say. */
export function detectedLanguage({ text, ui, lexicon, detect }: Omit<ReadRequestInput, 'pair'>): Lang | null {
  if (text.trim() === '') return null;
  return detect(text, { hits: lexicon?.hits(text) ?? {}, ui }).lang;
}

export function readRequest(input: ReadRequestInput): PageRequest {
  const { pair, ui, lexicon } = input;
  const text = input.text.normalize('NFC').trim();
  const direction = directionOf(pair, detectedLanguage({ ...input, text }) ?? ui, ui);
  const isListed =
    (lexicon?.words(text, direction.from).length ?? 0) + (lexicon?.forms(text, direction.from).length ?? 0) > 0;
  return { ...direction, text, kind: isListed || isSingleWord(text) ? 'word' : 'sentence', needsEngine: !isListed };
}

/** Whether a tap on the button starts a download. The cost must stand above the button before that tap. */
export function startsDownload(
  status: EngineStatus | null,
  { needsEngine }: Pick<PageRequest, 'needsEngine'>,
): boolean {
  return needsEngine && (status?.state === 'needs-download' || status?.state === 'failed');
}
