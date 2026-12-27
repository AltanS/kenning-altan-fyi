/** What every model feature does the same way: is a model here, and what can go wrong while it runs. */
import type { EngineReason, GenerateResult, GuardFailure, LanguageModel } from '#app/lib/ai/contracts';
import type { ModelRequest } from '#app/lib/ai/lm/client';
import { ModelError } from '#app/lib/ai/lm/errors';
import { rowOf, type TutorMove } from '#app/lib/ai/tutor/ask-table';
import { infoOf } from '#app/lib/ai/tutor/results';
import type { Lang } from '#app/lib/lang';

export interface FeatureDeps {
  model: () => Promise<LanguageModel | null>;
}

/** What the model is asked for, and the language it writes in or about. */
export interface Use {
  move: TutorMove;
  lang: Lang;
}

export interface OpenModel {
  model: LanguageModel;
  /** No fluent person has read what this model writes here. The screen says so. */
  unread: boolean;
}

/** What a feature answers to a tap. The screen draws each case in another way. */
export type FeatureAnswer<Value> =
  | { state: 'ok'; value: Value; modelId: string; unread: boolean }
  /** The guards stopped the text. The screen shows what is written without a model. */
  | { state: 'refused'; failure: GuardFailure }
  /** The model broke or was ended in the middle. The next tap starts it again. */
  | { state: 'stopped' }
  /** Another tab holds the model. */
  | { state: 'other-tab' }
  /** No model on this device: no control at all. */
  | { state: 'absent' };

/** The files are not here. Every other failure is one of the runtime, and a new tap may try again. */
const FILES_MISSING = new Set<EngineReason>(['network', 'hash', 'no-room', 'evicted']);

export function isUnread(modelId: string, { move, lang }: Use): boolean {
  const { family, cls } = rowOf(modelId, 'device');
  return infoOf({ family, cls, move, lang }).standing !== 'read';
}

/** null: the screen shows no control. It starts no download and loads nothing. */
export async function openModel(deps: FeatureDeps, use: Use): Promise<OpenModel | null> {
  const model = await deps.model();
  if (model === null) return null;
  const { state, reason } = await model.status();
  const canTry = state === 'ready' || (state === 'failed' && (reason === undefined || !FILES_MISSING.has(reason)));
  return canTry ? { model, unread: isUnread(model.modelId, use) } : null;
}

export type Generated =
  { state: 'text'; text: string; finish: GenerateResult['finish'] } | { state: 'stopped' } | { state: 'other-tab' };

/** One request. An abort by the caller throws, everything else that ends the model is an answer. */
export async function generateText(model: LanguageModel, request: ModelRequest): Promise<Generated> {
  try {
    const { text, finish } = await model.generate(request);
    request.signal?.throwIfAborted();
    // Ended by an unload and not by the caller.
    return finish === 'abort' ? { state: 'stopped' } : { state: 'text', text, finish };
  } catch (error) {
    request.signal?.throwIfAborted();
    if (error instanceof ModelError) return { state: error.reason === 'other-tab' ? 'other-tab' : 'stopped' };
    throw error;
  }
}
