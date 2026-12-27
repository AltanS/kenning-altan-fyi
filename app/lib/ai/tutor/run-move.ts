/** One question of a written move: ask, check sentence by sentence, try once more, and mark what may be shown. */
import type { ModelPort, ModelRef } from '#app/lib/ai/model/port';
import type { AskStyle, GuardName, TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { CheckText } from '#app/lib/ai/tutor/check';
import type { ModelMark, Tutor, TutorAnswer, TutorModel } from '#app/lib/ai/tutor/contracts';
import { quotedToBraces, unmarked } from '#app/lib/ai/tutor/marked-text';
import type { Prompt } from '#app/lib/ai/tutor/moves/move';
import type { ExplainLang, Lang } from '#app/lib/lang';

export interface MoveDeps {
  port: ModelPort;
  check: CheckText;
  /** From the test results, for the mark under the answer. */
  info: Tutor['infoOf'];
}

export interface MoveRun {
  move: TutorMove;
  model: TutorModel;
  style: AskStyle;
  prompt: Prompt;
  lang: Lang;
  explainIn: ExplainLang;
  facts: readonly string[];
  onSentence?: (text: string) => void;
  signal?: AbortSignal;
}

export function markOf({ model, move, lang, info }: { model: TutorModel; move: TutorMove; lang: Lang; info: MoveDeps['info'] }): ModelMark {
  const { label, name, maker, provider, place, family, cls } = model;
  // The screens draw 'model' as it stands, and a kept note says it for as long as it is kept: so the name, not the id.
  return { model: label, name, maker, provider, place, family, cls, standing: info({ family, cls, move, lang }).standing };
}

interface MoveRequest extends Pick<MoveRun, 'move' | 'style' | 'prompt'> {
  /** Every language that the model has to read or write. */
  langs: readonly Lang[];
}

/** The same request for every move, so that no move forgets the thinking, the limit of its row or its languages. */
export function requestOf({ move, style, prompt, langs }: MoveRequest) {
  return { purpose: 'tutor:' + move, system: prompt.system, messages: prompt.messages, maxTokens: style.maxTokens, thinking: style.thinking, langs };
}

interface Attempt {
  ref: ModelRef;
  temperature: number;
}

type Outcome = TutorAnswer<string> | { state: 'retry'; failure: GuardName };

async function attemptOnce(deps: MoveDeps, run: MoveRun, { ref, temperature }: Attempt): Promise<Outcome> {
  const { lang, move, style, onSentence } = run;
  const { check } = deps;
  const segmenter = new Intl.Segmenter(lang === run.explainIn ? lang : run.explainIn, { granularity: 'sentence' });
  const stop = new AbortController();
  const signal = run.signal === undefined ? stop.signal : AbortSignal.any([run.signal, stop.signal]);
  let streamed = '';
  let seen = 0;
  let shown = '';
  let marked = '';
  let failure: GuardName | null = null;

  const show = (sentence: string): void => {
    // The guards read what the model wrote, without signs of ours, and before our braces would look like markup.
    const plainSentence = unmarked(sentence);
    const text = shown + plainSentence;
    failure ??= check({ move, guards: style.guards, text: text.trim(), sentence: plainSentence.trim(), lang, explainIn: run.explainIn, facts: run.facts });
    if (failure !== null) return stop.abort();
    shown = text;
    const written = quotedToBraces(plainSentence);
    marked += written;
    if (written.trim() !== '') onSentence?.(written.trim());
  };
  /** Every sentence but the last one is whole: the last can still grow. */
  const onDelta = (chunk: string): void => {
    streamed += chunk;
    const whole = [...segmenter.segment(streamed.slice(seen))].slice(0, -1);
    for (const { segment } of whole) {
      if (failure !== null) return;
      seen += segment.length;
      show(segment);
    }
  };

  const result = await deps.port.ask(ref, { ...requestOf({ ...run, langs: [lang, run.explainIn] }), temperature, signal, onDelta: onSentence === undefined ? undefined : onDelta });
  if (failure === null && !result.ok) return { state: 'problem', problem: result.problem };
  if (failure === null && result.ok) {
    const rest = [...segmenter.segment(result.text.slice(seen))].map(({ segment }) => segment);
    // A text that was cut at the limit ends in half a sentence, and half a sentence can say the opposite.
    for (const sentence of result.finish === 'length' ? rest.slice(0, -1) : rest) {
      if (failure !== null) break;
      show(sentence);
    }
    if (failure === null && shown.trim() === '') return result.finish === 'length' ? { state: 'problem', problem: 'cut-off' } : { state: 'retry', failure: 'empty' };
  }
  if (failure === null) return { state: 'ok', value: marked.trim(), mark: markOf({ model: run.model, move, lang, info: deps.info }) };
  // Once a sentence stands on the page, a second answer would contradict it.
  return onSentence !== undefined && shown !== '' ? { state: 'refused', failure } : { state: 'retry', failure };
}

export async function runMove(deps: MoveDeps, run: MoveRun): Promise<TutorAnswer<string>> {
  const { style, model } = run;
  if (!style.offered) return { state: 'not-offered', cls: model.cls };
  const temperatures = style.againTemperature === null ? [style.temperature] : [style.temperature, style.againTemperature];
  let failure: GuardName = 'empty';
  for (const temperature of temperatures) {
    const outcome = await attemptOnce(deps, run, { ref: model.ref, temperature });
    if (outcome.state !== 'retry') return outcome;
    failure = outcome.failure;
  }
  return { state: 'refused', failure };
}
