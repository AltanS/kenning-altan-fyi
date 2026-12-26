/** What every model feature does the same way: may it run here, and what can go wrong while it runs. */
import type {
  EngineReason,
  FeatureGate,
  GateContext,
  GenerateResult,
  GuardFailure,
  LanguageModel,
} from '#app/lib/ai/contracts';
import type { ModelRequest } from '#app/lib/ai/lm/client';
import { ModelError } from '#app/lib/ai/lm/errors';

export interface FeatureDeps {
  model: () => Promise<LanguageModel | null>;
  gate: FeatureGate;
}

export interface OpenModel {
  model: LanguageModel;
  /** Staging only: the screen adds "Not checked by a fluent reader yet". */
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
  /** Closed gate or no model on this device: no control at all. */
  | { state: 'absent' };

/** The files are not here. Every other failure is one of the runtime, and a new tap may try again. */
const FILES_MISSING = new Set<EngineReason>(['network', 'hash', 'no-room', 'evicted']);

/** null: the screen shows no control. It starts no download and loads nothing. */
export async function openModel(deps: FeatureDeps, context: Omit<GateContext, 'modelId'>): Promise<OpenModel | null> {
  const model = await deps.model();
  if (model === null) return null;
  const decision = deps.gate.decide({ ...context, modelId: model.modelId });
  if (decision === 'closed') return null;
  const { state, reason } = await model.status();
  const canTry = state === 'ready' || (state === 'failed' && (reason === undefined || !FILES_MISSING.has(reason)));
  return canTry ? { model, unread: decision === 'unread' } : null;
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
