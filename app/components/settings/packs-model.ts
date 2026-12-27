/** Which packs Settings lists, and what each state shows. */
import { LANGS, type Lang } from '#app/lib/lang';
import type { PackEntry, PackManifest, PackState } from '#app/lib/packs/manifest';

/** The language model has its own rows (ai-device-rows.tsx): its pack and its runtimes are not listed here. */
export function listedPacks(manifest: PackManifest): PackEntry[] {
  return manifest.packs.filter((pack) => pack.kind !== 'lm' && pack.runtime === undefined);
}

export interface ReaderLanguages {
  /** The learned language, null before one is chosen. */
  learning: Lang | null;
  /** The language meanings are shown in, or the app language while nothing is learned. */
  own: Lang;
}

type Pair = NonNullable<PackEntry['pair']>;

function isOwnPair({ from, to }: Pair, { learning, own }: ReaderLanguages): boolean {
  if (learning === null) return from === own || to === own;
  return (from === learning && to === own) || (from === own && to === learning);
}

function isOwn(pack: PackEntry, reader: ReaderLanguages): boolean {
  if (pack.pair !== undefined) return isOwnPair(pack.pair, reader);
  if (pack.lang !== undefined) return pack.lang === reader.learning;
  return true;
}

/** Every translation pack goes to English or comes from it. */
const PAIRS: Pair[] = LANGS.filter((lang) => lang !== 'en').flatMap((lang) => [
  { from: lang, to: 'en' },
  { from: 'en', to: lang },
]);

/** How many rows the reader's own list will have, before the manifest is there. Right for a full manifest and nothing on the device. */
export function usualRows(reader: ReaderLanguages): number {
  const pairs = PAIRS.filter((pair) => isOwnPair(pair, reader)).length;
  // The words and the engine. A learned language brings its course and its sentences.
  return pairs + (reader.learning === null ? 2 : 4);
}

/** The order a reader thinks in: their pairs, from the learned language first, then words, course, sentences and the engine. */
function rank(pack: PackEntry, { learning }: ReaderLanguages): number {
  if (pack.kind === 'mt') return pack.pair?.from === learning ? 0 : 1;
  return { lexicon: 2, course: 3, sentences: 4, engine: 5, lm: 6 }[pack.kind];
}

/**
 * Splits the list. A pack of another language goes behind "More languages", unless something of it is on the
 * device or happening to it: what takes room or needs a tap is never hidden.
 */
export interface ArrangedPacks<Row> {
  main: Row[];
  more: Row[];
}

export function arrangePacks<Row extends { pack: PackEntry; state: PackState }>(rows: readonly Row[], reader: ReaderLanguages): ArrangedPacks<Row> {
  const sorted = rows.toSorted((a, b) => rank(a.pack, reader) - rank(b.pack, reader));
  const own = sorted.filter((row) => isOwn(row.pack, reader));
  const busy = sorted.filter((row) => !isOwn(row.pack, reader) && row.state.state !== 'absent');
  return { main: [...own, ...busy], more: sorted.filter((row) => !isOwn(row.pack, reader) && row.state.state === 'absent') };
}

export function packBytes(pack: PackEntry): number {
  return pack.files.reduce((sum, file) => sum + file.bytes, 0);
}

/** The states that change without the reader doing anything here, so the row looks again. */
export function isMoving(state: PackState): boolean {
  return state.state === 'downloading' || state.state === 'other-tab';
}

const MB = 1_000_000;
const GB = 1_000_000_000;

export interface SizeText {
  key: 'common.mb' | 'common.gb';
  n: string;
}

/** Under one megabyte still reads "1 MB": a zero would say there is nothing. */
export function sizeText(bytes: number, language: string): SizeText {
  if (bytes >= GB) return { key: 'common.gb', n: new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(bytes / GB) };
  return { key: 'common.mb', n: new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format(Math.max(bytes > 0 ? 1 : 0, Math.round(bytes / MB))) };
}
