/** What the moves of a talk share: the mark of the model, and one question through the port. */
import type { AiProblem, AskRequest, ModelPort } from '#app/lib/ai/model/port';
import { styleOf, type AskStyle, type TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { ModelMark, TutorModel } from '#app/lib/ai/tutor/contracts';
import { infoOf } from '#app/lib/ai/tutor/results';
import type { Lang } from '#app/lib/lang';
import type { LineAnswer } from './partner';

export function markOf({ model, move, lang }: { model: TutorModel; move: TutorMove; lang: Lang }): ModelMark {
  const { label, name, maker, provider, place, family, cls } = model;
  return { model: label, name, maker, provider, place, family, cls, standing: infoOf({ family, cls, move, lang }).standing };
}

/** The row for this model. Its class is handed in, because the learner may have chosen another one in Settings. */
export function rowFor(move: TutorMove, { ref, place, cls }: TutorModel): AskStyle {
  return styleOf(move, { model: ref.model, place, override: cls });
}

export interface AskMove {
  port: ModelPort;
  model: TutorModel;
  move: TutorMove;
  style: Pick<AskStyle, 'thinking'>;
  /** What the learner writes in and what comes back. A model that lacks one of them is not asked. */
  langs: readonly Lang[];
}

export type MoveRequest = Pick<AskRequest, 'system' | 'messages' | 'maxTokens' | 'temperature' | 'json' | 'signal'>;

export async function askMove({ port, model, move, style, langs }: AskMove, request: MoveRequest): Promise<LineAnswer> {
  const answer = await port.ask(model.ref, { ...request, purpose: 'tutor:' + move, thinking: style.thinking, langs });
  return answer.ok ? { ok: true, text: answer.text, finish: answer.finish } : { ok: false, problem: answer.problem };
}

/**
 * An answer that has to be whole. Half a list or half a note is worth nothing. Some models think until their room is
 * used up and never write (Gemma 4 26B, 69 of 72 lists), so a cut answer is asked for once more without thinking.
 */
export async function askWhole(ask: AskMove, request: MoveRequest): Promise<{ ok: true; text: string } | { ok: false; problem: AiProblem }> {
  const answer = await askMove(ask, request);
  if (!answer.ok || answer.finish === 'stop') return answer;
  if (ask.style.thinking === 'off') return { ok: false, problem: 'cut-off' };
  return askWhole({ ...ask, style: { thinking: 'off' } }, request);
}

/** 'json' only where the model has a schema level. Without one it gets the lines that a small model gets. */
export async function formatFor({ port, model }: Pick<AskMove, 'port' | 'model'>, style: AskStyle): Promise<'lines' | 'json'> {
  if (style.format !== 'json') return 'lines';
  const info = await port.info(model.ref);
  return info === null || info.caps.schema === 'none' ? 'lines' : 'json';
}
