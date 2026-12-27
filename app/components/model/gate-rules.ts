/** What a screen asks before it keeps a place free for a second translation. */
import type { Capability, LanguageModel } from '#app/lib/ai/contracts';
import { ENGINE_TABLE } from '#app/lib/ai/engine-table';
import { pairKey, type Lang } from '#app/lib/lang';

export interface SecondRules {
  model: () => Promise<LanguageModel | null>;
  capability: () => Promise<Pick<Capability, 'tier'>>;
}

export type CanSecond = (from: Lang, to: Lang) => Promise<boolean>;

/** The same questions as features/translate.ts asks, without a call of the model. */
export function createCanSecond({ model, capability }: SecondRules): CanSecond {
  return async (from, to) => {
    if (from === to) return false;
    const { tier } = await capability();
    if (ENGINE_TABLE[tier][pairKey(from, to)]?.second !== 'model') return false;
    const loaded = await model();
    return loaded !== null && (await loaded.status()).state === 'ready';
  };
}
