import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import type { Lang } from '#app/lib/lang';
import { withoutArticle } from '#app/lib/tutor/check/article';
import { compare, type CompareOptions } from '#app/lib/tutor/check/compare';
import { editDistance } from '#app/lib/tutor/check/distance';
import { expand } from '#app/lib/tutor/check/expand';
import { normalise, readings } from '#app/lib/tutor/check/normalise';
import { isOneTypo } from '#app/lib/tutor/check/typo';
import { hasSwappedEi } from '#app/lib/tutor/check/spelling';
import { isWrongPair } from '#app/lib/tutor/check/word-pairs';
import { resolveAnswerMode } from '#app/lib/tutor/exercise/answer-mode';
import { isOpenItem, type CheckContext, type CheckItem, type CheckResult, type ExerciseItem, type Slip, type Verdict, type Wrong } from '#app/lib/tutor/types';

const SLIP_WEIGHT = { mark: 1, letter: 2, typo: 3 } as const satisfies Record<Slip, number>;

function closestKey({ keys, typed, lang }: { keys: readonly string[]; typed: string; lang: Lang }): string {
  const given = normalise(typed, lang);
  // Measured once for each key. Inside a sort it was measured twice for every comparison, which took seconds for a long sentence with 64 keys.
  const distances = keys.map((key) => editDistance({ from: given, to: normalise(key, lang) }));
  return keys[distances.indexOf(Math.min(...distances))] ?? '';
}

/** The named wrong answer that was typed. `loosely` also reads one with its apostrophe left out. */
function findWrong({ wrong, typed, lang, loosely }: { wrong: readonly Wrong[]; typed: string; lang: Lang; loosely: boolean }): Wrong | null {
  const flat = (text: string): string => (loosely ? text.replaceAll("'", '') : text);
  const given = new Set(readings(typed, lang).map(flat));
  const isSame = (answer: string): boolean => given.has(flat(normalise(answer, lang)));
  return wrong.find((entry) => expand(entry.answer, lang).some(isSame)) ?? null;
}

function verdict(result: Verdict, closest: string): CheckResult {
  return { kind: 'verdict', verdict: result, closest };
}

/** True when a closed answer is one typing error away, so the learner gets a second look before the verdict. */
function isNearMiss({ item, typed, keys, lang, knownForms }: { item: ExerciseItem; typed: string; keys: readonly string[]; lang: Lang; knownForms: ReadonlySet<string> }): boolean {
  if (item.strict === true || item.type === 'choose') return false;
  const given = normalise(typed, lang);
  return !knownForms.has(given) && keys.some((key) => isOneTypo({ typed: given, key: normalise(key, lang) }));
}

/** The dictionary form that the item prints. An open gap has none that its answer must share. */
function baseOf(item: ExerciseItem): string | null {
  if (item.type === 'form') return item.lemma;
  return item.type === 'gap' && item.open !== true ? (item.cue ?? null) : null;
}

/** One reading of the answer. The order matters: exact key, named wrong answer, tolerated slip, then the rest. */
function checkWritten(item: ExerciseItem, typed: string, { lang, knownForms, nudged, isBaseForm, base }: CheckContext): CheckResult {
  if (normalise(typed, lang) === '') return { kind: 'nudge', reason: 'empty' };
  const options: CompareOptions = { lang, knownForms, strict: item.strict === true, allowTypo: item.type === 'translate' && lang !== 'tr', onlyFingerSlips: true, isBaseForm, base: baseOf(item) ?? base ?? null };
  const keys = item.accepted.flatMap((pattern) => expand(pattern, lang));
  const hits = keys.flatMap((key) => {
    const match = compare({ typed, key, options });
    return match === null ? [] : [{ key, slip: match.slip }];
  });
  const exact = hits.find((hit) => hit.slip === null);
  if (exact !== undefined) return verdict({ kind: 'correct', slip: null }, exact.key);

  const closest = closestKey({ keys, typed, lang });
  // Before the named mistakes and the tolerated slips: this text is right language, so it is neither.
  const given = new Set(readings(typed, lang));
  const other = (item.other ?? []).find((entry) => expand(entry.answer, lang).some((answer) => given.has(normalise(answer, lang))));
  if (other !== undefined) return { kind: 'nudge', reason: { says: other.says } };
  const named = findWrong({ wrong: item.wrong, typed, lang, loosely: false });
  if (named !== null) return verdict({ kind: 'miss', errorTag: named.tag }, closest);

  const [best] = hits.toSorted((a, b) => SLIP_WEIGHT[a.slip ?? 'mark'] - SLIP_WEIGHT[b.slip ?? 'mark']);
  if (best !== undefined) return verdict({ kind: 'correct', slip: best.slip }, best.key);
  // Only now: a tolerated right answer must never lose to a wrong one read without its apostrophe.
  const loose = findWrong({ wrong: item.wrong, typed, lang, loosely: true });
  if (loose !== null) return verdict({ kind: 'miss', errorTag: loose.tag }, closest);
  // The wrong word of a pair is a miss also in a sentence, which is otherwise never called wrong.
  if (keys.some((key) => isWrongPair({ typed, key, lang }))) return verdict({ kind: 'miss', errorTag: null }, closest);
  if (isOpenItem(item) || keys.some((key) => hasSwappedEi({ typed, key, lang }))) return verdict({ kind: 'not-checked' }, closest);
  if (!nudged && isNearMiss({ item, typed, keys, lang, knownForms })) return { kind: 'nudge', reason: 'near' };
  return verdict({ kind: 'miss', errorTag: null }, closest);
}

/**
 * What the typed text may stand for. With a printed stem it is the ending, joined to the stem or as a
 * word of its own ("zu" + "der"), or the whole answer typed out. The likeliest comes first and wins a tie.
 */
function writtenForms({ item, typed, lang }: { item: ExerciseItem; typed: string; lang: Lang }): string[] {
  if (item.type !== 'gap' && item.type !== 'form') return [typed];
  const mode = resolveAnswerMode(item, lang);
  const text = typed.trim();
  if (mode.mode === 'whole' || text === '') return [typed];
  const stem = lowerCaseFor(mode.stem, lang);
  const lower = lowerCaseFor(text, lang);
  const joined = mode.stem + text;
  if (lower.startsWith(stem + stem)) return [text.slice(mode.stem.length), text, joined];
  if (lower.startsWith(stem)) return [text, joined];
  const variants = (patterns: string[]): string[] => patterns.flatMap((pattern) => expand(pattern, lang));
  const accepted = variants(item.accepted);
  const named = variants([...item.wrong, ...(item.other ?? [])].map((entry) => entry.answer));
  // The stem is printed, so nobody writes an article after it as an ending: "die Tür" after "T" is the whole word.
  // An item with an article in one of its answers asks for it, and there "a teachers" stays what it is.
  const bare = withoutArticle(text, lang);
  const isArticleAsked = [...accepted, ...named].some((key) => withoutArticle(key, lang) !== key);
  if (bare !== text && !isArticleAsked && lowerCaseFor(bare, lang).startsWith(stem)) return [bare, joined];
  const spaced = `${mode.stem} ${text}`;
  const isApart = (key: string): boolean => lowerCaseFor(key, lang).startsWith(`${stem} `);
  // Only an item that itself has a word after the stem is read so: Turkish joins freely, and "bil iyormusun" is not meant.
  if (![...accepted, ...named].some(isApart)) return [joined, text];
  return accepted.every(isApart) ? [spaced, joined, text] : [joined, spaced, text];
}

/** How good a reading is for the learner. A right reading always beats a wrong one. */
function rankOf(result: CheckResult): number {
  if (result.kind === 'nudge' && result.reason instanceof Object) return 1.5;
  if (result.kind === 'nudge') return result.reason === 'empty' ? 6 : 4;
  if (result.verdict.kind === 'correct') return result.verdict.slip === null ? 0 : 1;
  if (result.verdict.kind === 'not-checked') return 3;
  return result.verdict.errorTag === null ? 5 : 2;
}

export interface ReadAnswer {
  /** The word or sentence as it was read, for "You wrote ...": with the stem, when only the ending was typed. */
  written: string;
  result: CheckResult;
}

/** The verdict on what the learner typed, and what it was read as. The screen passes the field's text as it is. */
export function readAnswer({ item, typed, context }: { item: ExerciseItem; typed: string; context: CheckContext }): ReadAnswer {
  const readingsOfTyped = writtenForms({ item, typed, lang: context.lang }).map((written) => ({ written, result: checkWritten(item, written, context) }));
  const [best] = readingsOfTyped.toSorted((a, b) => rankOf(a.result) - rankOf(b.result));
  if (best === undefined) throw new Error(`No reading of an answer to ${item.id}`);
  return best;
}

/** One check for every course item. */
export const checkItem: CheckItem = (item, typed, context) => readAnswer({ item, typed, context }).result;
