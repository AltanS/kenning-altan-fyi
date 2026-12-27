/** The moves that answer beside a sentence: its parts, two more examples, and a second translation. */
import type { SecondRequest, SentenceNote } from '#app/lib/ai/contracts';
import { hasMisleadingPart } from '#app/lib/ai/features/explain-sentence/check-parts';
import { checkTranslation, matchedParts } from '#app/lib/ai/lm/guards';
import { styleOf, type TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { TutorContent } from '#app/lib/ai/tutor/content';
import type { TutorAnswer, TutorLevel, TutorModel } from '#app/lib/ai/tutor/contracts';
import { findExamples } from '#app/lib/ai/tutor/moves/more-examples';
import type { Prompt } from '#app/lib/ai/tutor/moves/move';
import { secondTranslation, translationFacts } from '#app/lib/ai/tutor/moves/second-translation';
import { sentenceParts, type PartsInput } from '#app/lib/ai/tutor/moves/sentence-parts';
import { markOf, requestOf, type MoveDeps } from '#app/lib/ai/tutor/run-move';
import type { Lang } from '#app/lib/lang';

export interface NoteMoveDeps extends Pick<MoveDeps, 'port' | 'info'> {
  model: () => Promise<TutorModel | null>;
}

const MAX_SENTENCE = 200;

interface Lines {
  model: TutorModel;
  move: TutorMove;
  langs: readonly Lang[];
  prompt: Prompt;
  signal?: AbortSignal;
}

/** The answer in whole lines: the one that the limit cut in the middle is left out. */
async function askLines(deps: NoteMoveDeps, { model, move, langs, prompt, signal }: Lines) {
  const style = styleOf(move, { model: model.ref.model, place: model.place, override: model.cls });
  const result = await deps.port.ask(model.ref, { ...requestOf({ move, style, prompt, langs }), temperature: style.temperature, signal });
  if (!result.ok) return result;
  return { ok: true as const, text: result.finish === 'length' ? result.text.split('\n').slice(0, -1).join('\n') : result.text };
}

export function createSentenceParts(deps: NoteMoveDeps) {
  return async (input: PartsInput & { signal?: AbortSignal }): Promise<TutorAnswer<SentenceNote[]>> => {
    const model = await deps.model();
    if (model === null) return { state: 'no-model' };
    const prompt = sentenceParts(input);
    if (prompt === null) throw new Error('A sentence and its translation are in two languages.');
    const { sentence, translation, lang, translationLang, signal } = input;
    if (sentence.length > MAX_SENTENCE) return { state: 'refused', failure: 'too-long' };
    const answer = await askLines(deps, { model, move: 'sentence-parts', langs: [lang, translationLang], prompt, signal });
    if (!answer.ok) return { state: 'problem', problem: answer.problem };
    const checked = matchedParts({ answer: answer.text, sentence, translation });
    const none = { state: 'ok', value: [], mark: markOf({ model, move: 'sentence-parts', lang, info: deps.info }) } as const;
    // Nothing that stands in both sentences is no fault to report: there is no part to show.
    if (!checked.ok) return checked.failure === 'not-in-sentence' || checked.failure === 'empty' ? { ...none, value: [] } : { state: 'refused', failure: checked.failure };
    if (hasMisleadingPart({ lines: checked.text, sentence, translation, lang, translationLang })) return { ...none, value: [] };
    const value = checked.text.split('\n').map((line): SentenceNote => {
      const [words = '', text = ''] = line.split(' = ');
      return { kind: 'part', words: [words], text };
    });
    return { state: 'ok', value, mark: markOf({ model, move: 'sentence-parts', lang, info: deps.info }) };
  };
}

export interface ExamplesRequest {
  lang: Lang;
  level: TutorLevel;
  /** `pattern` finds any form of the phrase in a sentence. */
  phrase: { text: string; meaning: string; pattern: RegExp };
  /** The sentence of the reader, which is no new example. */
  own: string;
  signal?: AbortSignal;
}

export function createExamples(deps: NoteMoveDeps) {
  return async ({ lang, level, phrase, own, signal }: ExamplesRequest): Promise<TutorAnswer<SentenceNote[]>> => {
    const model = await deps.model();
    if (model === null) return { state: 'no-model' };
    const style = styleOf('more-examples', { model: model.ref.model, place: model.place, override: model.cls });
    const found = await findExamples({
      style,
      lang,
      level,
      phrase,
      pattern: phrase.pattern,
      own,
      ask: ({ maxTokens, temperature, ...prompt }) =>
        deps.port.ask(model.ref, { ...requestOf({ move: 'more-examples', style, prompt, langs: [lang] }), maxTokens, temperature, signal }),
    });
    if (!found.ok) return 'problem' in found ? { state: 'problem', problem: found.problem } : { state: 'refused', failure: found.failure };
    const value = found.lines.map((text): SentenceNote => ({ kind: 'example', words: [phrase.text], text }));
    return { state: 'ok', value, mark: markOf({ model, move: 'more-examples', lang, info: deps.info }) };
  };
}

const PARAGRAPH_ABOVE = 600;
const SPARE_TOKENS = 40;

/** What may differ between two answers that say the same. */
function comparable(text: string, lang: Lang): string {
  return text
    .normalize('NFC')
    .replaceAll(/[’‘]/gu, "'")
    .replaceAll(/[“”„«»]/gu, '"')
    .replaceAll(/\s+/gu, ' ')
    .trim()
    .replaceAll(/^"|"$/gu, '')
    .replace(/[\s.!?…]+$/u, '')
    .toLocaleLowerCase(lang);
}

export interface SecondTranslationDeps extends NoteMoveDeps {
  content: Pick<TutorContent, 'lexicon'>;
}

export function createSecondTranslation(deps: SecondTranslationDeps) {
  return async ({ text, from, to, first, signal, onPart }: SecondRequest): Promise<TutorAnswer<{ text: string; isSame: boolean }>> => {
    const model = await deps.model();
    if (model === null) return { state: 'no-model' };
    const style = styleOf('second-translation', { model: model.ref.model, place: model.place, override: model.cls });
    const mostTokens = style.contextTokens;
    const lexicon = mostTokens === 0 ? null : await deps.content.lexicon();
    // A long text goes paragraph by paragraph, and the separators stay as they were.
    const pieces = text.length > PARAGRAPH_ABOVE ? text.split(/(\n+)/u) : [text];
    let translated = '';
    for (const piece of pieces) {
      if (piece.trim() === '') {
        translated += piece;
        continue;
      }
      const facts = mostTokens === 0 ? null : translationFacts({ text: piece, from, to, lexicon, mostTokens });
      const prompt = secondTranslation({ text: piece, from, to, facts });
      const request = requestOf({ move: 'second-translation', style, prompt, langs: [from, to] });
      const maxTokens = Math.max(request.maxTokens, Math.ceil(piece.length / 2) + SPARE_TOKENS);
      const result = await deps.port.ask(model.ref, { ...request, maxTokens, temperature: style.temperature, signal });
      if (!result.ok) return { state: 'problem', problem: result.problem };
      if (result.finish === 'length') return { state: 'refused', failure: 'too-long' };
      const checked = checkTranslation({ source: piece, text: result.text, to });
      if (!checked.ok) return { state: 'refused', failure: checked.failure };
      translated += checked.text;
      onPart?.(translated);
    }
    const isSame = comparable(translated, to) === comparable(first, to);
    return { state: 'ok', value: { text: translated, isSame }, mark: markOf({ model, move: 'second-translation', lang: to, info: deps.info }) };
  };
}
