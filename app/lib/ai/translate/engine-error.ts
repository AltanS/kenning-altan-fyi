/** An engine failure that the screen can name. The reason is a machine code, never user copy. */
import type { EngineReason } from '#app/lib/ai/contracts';

export class EngineError extends Error {
  readonly reason: EngineReason;

  constructor(reason: EngineReason, options?: ErrorOptions) {
    super(`The translation engine failed: ${reason}`, options);
    this.name = 'EngineError';
    this.reason = reason;
  }
}
