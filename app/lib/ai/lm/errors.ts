import type { EngineReason } from '#app/lib/ai/contracts';

/** A load or a request that the model could not do. `reason` null: it crashed, or it is not installed. */
export class ModelError extends Error {
  override readonly name = 'ModelError';
  readonly reason: EngineReason | null;

  constructor(reason: EngineReason | null, message: string) {
    super(message);
    this.reason = reason;
  }
}
