/** What the screens ask of the gates before they draw anything. */
import type { Capability, FeatureGate, LanguageModel } from '#app/lib/ai/contracts';
import { ENGINE_TABLE } from '#app/lib/ai/engine-table';
import { LANGS, pairKey, type Lang } from '#app/lib/lang';

export interface SecondRules {
  model: () => Promise<LanguageModel | null>;
  gate: FeatureGate;
  capability: () => Promise<Pick<Capability, 'tier'>>;
}

export type CanSecond = (from: Lang, to: Lang) => Promise<boolean>;

/** The same questions as features/translate.ts asks, without a call of the model, so a screen can keep a place free. */
export function createCanSecond({ model, gate, capability }: SecondRules): CanSecond {
  return async (from, to) => {
    if (from === to) return false;
    const { tier } = await capability();
    if (ENGINE_TABLE[tier][pairKey(from, to)]?.second !== 'model') return false;
    const loaded = await model();
    if (loaded === null) return false;
    if (gate.decide({ modelId: loaded.modelId, feature: 'translate', target: to, source: from }) === 'closed') {
      return false;
    }
    return (await loaded.status()).state === 'ready';
  };
}

/** true when at least one thing this model could do is allowed, so a download is worth offering. */
export function anyOpen(gate: FeatureGate, modelId: string): boolean {
  const isOpen = (
    feature: 'explain-sentence' | 'more-examples' | 'talk' | 'translate',
    target: Lang,
    source: Lang | null,
  ) => gate.decide({ modelId, feature, target, source }) !== 'closed';
  return LANGS.some(
    (target) =>
      isOpen('talk', target, null) ||
      isOpen('more-examples', target, null) ||
      LANGS.some(
        (source) =>
          source !== target && (isOpen('explain-sentence', target, source) || isOpen('translate', target, source)),
      ),
  );
}
