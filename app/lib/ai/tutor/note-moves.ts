/** The two moves that answer in notes under a sentence: its parts, and two more examples. */
import type { SentenceNote } from '#app/lib/ai/contracts';
import { hasMisleadingPart } from '#app/lib/ai/features/explain-sentence/check-parts';
import { exampleLines, matchedParts } from '#app/lib/ai/lm/guards';
import { styleOf, type TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { TutorAnswer, TutorLevel, TutorModel } from '#app/lib/ai/tutor/contracts';
import { moreExamples } from '#app/lib/ai/tutor/moves/more-examples';
import type { Prompt } from '#app/lib/ai/tutor/moves/move';
import { sentenceParts, type PartsInput } from '#app/lib/ai/tutor/moves/sentence-parts';
import { markOf, requestOf, type MoveDeps } from '#app/lib/ai/tutor/run-move';
import type { Lang } from '#app/lib/lang';

export interface NoteMoveDeps extends Pick<MoveDeps, 'port' | 'standing'> {
  model: () => Promise<TutorModel | null>;
}

const MAX_SENTENCE = 200;

interface Lines {
  model: TutorModel;
  move: TutorMove;
  lang: Lang;
  prompt: Prompt;
  signal?: AbortSignal;
}

/** The answer in whole lines: the one that the limit cut in the middle is left out. */
async function askLines(deps: NoteMoveDeps, { model, move, prompt, signal }: Lines) {
  const style = styleOf(move, { model: model.ref.model, place: model.place, override: model.cls });
  const result = await deps.port.ask(model.ref, { ...requestOf({ move, style, prompt }), temperature: style.temperature, signal });
  if (!result.ok) return result;
  return { ok: true as const, text: result.finish === 'length' ? result.text.split('\n').slice(0, -1).join('\n') : result.text };
}

export function createSentenceParts(deps: NoteMoveDeps) {
  return async (input: PartsInput & { signal?: AbortSignal }): Promise<TutorAnswer<SentenceNote[]>> => {
    const model = await deps.model();
    if (model === null) return { state: 'no-model' };
    const prompt = sentenceParts(input);
    if (prompt === null) return { state: 'not-offered', cls: model.cls };
    const { sentence, translation, lang, translationLang, signal } = input;
    if (sentence.length > MAX_SENTENCE) return { state: 'refused', failure: 'too-long' };
    const answer = await askLines(deps, { model, move: 'sentence-parts', lang, prompt, signal });
    if (!answer.ok) return { state: 'problem', problem: answer.problem };
    const checked = matchedParts({ answer: answer.text, sentence, translation });
    if (!checked.ok) return { state: 'refused', failure: checked.failure };
    if (hasMisleadingPart({ lines: checked.text, sentence, translation, lang, translationLang })) return { state: 'refused', failure: 'not-in-sentence' };
    const value = checked.text.split('\n').map((line): SentenceNote => {
      const [words = '', text = ''] = line.split(' = ');
      return { kind: 'part', words: [words], text };
    });
    return { state: 'ok', value, mark: markOf({ model, move: 'sentence-parts', lang, standing: deps.standing }) };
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
    const prompt = moreExamples({ style, lang, level, phrase });
    const answer = await askLines(deps, { model, move: 'more-examples', lang, prompt, signal });
    if (!answer.ok) return { state: 'problem', problem: answer.problem };
    const checked = exampleLines({ answer: answer.text, lang, phrase: phrase.pattern, own });
    if (!checked.ok) return { state: 'refused', failure: checked.failure };
    const value = checked.text.split('\n').map((text): SentenceNote => ({ kind: 'example', words: [phrase.text], text }));
    return { state: 'ok', value, mark: markOf({ model, move: 'more-examples', lang, standing: deps.standing }) };
  };
}
