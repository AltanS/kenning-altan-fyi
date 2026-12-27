import { KEY_PREFIX } from '#app/lib/ai/model/gate-rpc';
import { TUTOR_DRAFT_KEY } from '#app/lib/ai/tutor/contracts';

/**
 * The two values of the course maker in `kv`. They are NOT among `KvValues`, and must never be: everything that
 * reads or copies what a reader has knows only those. maker-store.ts writes them, left-over.ts deletes them, and
 * tests/unit/store/maker-secrets.test.ts looks for them in everything that leaves this device or this reader.
 */
export const MAKER_KEYS = {
  /** The key to the reader's account at the model provider. */
  key: 'openrouterKey',
  /** The course that is being made. It holds the wish, which can be private. */
  run: 'ownCourseRun',
} as const;

/**
 * Every value of `kv` that is NOT among `KvValues`, so that no export, no sync and no screen can read it. Text of a
 * learner or a key lies in each of them. left-over.ts deletes them all.
 */
export const HIDDEN_KV = {
  /** One key per connection: `keyName()` of the gate contract. */
  keyPrefix: KEY_PREFIX,
  makerRun: MAKER_KEYS.run,
  tutorDraft: TUTOR_DRAFT_KEY,
  /** The kept OpenRouter key of the first builds. It is deleted and not moved: the learner connects again. */
  oldKey: MAKER_KEYS.key,
} as const;

/** Values of the first builds of course mode. Other names of `AiKvValues` stand in for them. */
export const REMOVED_KV = ['makerModels', 'makerLimitUsd', 'makerStay', 'modelOffer'] as const;
