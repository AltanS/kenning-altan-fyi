/**
 * The calls the model slots need, behind a context so that a test can hand in fakes. The real ones are made at their
 * first use, inside effects and handlers only, because pages are also rendered on a server.
 */
import { createContext, useContext } from 'react';

import { detectCapability } from '#app/lib/ai/capability';
import type { DetectCapability, FeatureGate, LanguageModel, Translator } from '#app/lib/ai/contracts';
import {
  featureGate,
  getExplainSentence,
  getLanguageModel,
  getMoreExamples,
  getPacks,
  getTranslator,
  openTalk,
} from '#app/lib/ai/device';
import type { ExplainSentence } from '#app/lib/ai/features/explain-sentence';
import type { MoreExamples } from '#app/lib/ai/features/more-examples';
import type { OpenTalk } from '#app/lib/ai/features/talk';
import type { Concept } from '#app/lib/dictionary/contracts';
import type { DevicePacks } from '#app/lib/packs/client';
import { readPackFile } from '#app/lib/packs/read';
import { createCanSecond, type CanSecond } from './gate-rules';
import { readConcepts } from './lexicon';

export interface ModelServices {
  getTranslator: () => Translator;
  getLanguageModel: () => Promise<LanguageModel | null>;
  getPacks: () => DevicePacks;
  featureGate: FeatureGate;
  getExplainSentence: () => ExplainSentence;
  getMoreExamples: () => MoreExamples;
  openTalk: OpenTalk;
  canSecond: CanSecond;
  detectCapability: DetectCapability;
  /** null while the word list is not on this device. */
  readConcepts: () => Promise<Concept[] | null>;
}

export const browserModelServices: ModelServices = {
  getTranslator,
  getLanguageModel,
  getPacks,
  featureGate,
  getExplainSentence,
  getMoreExamples,
  openTalk,
  canSecond: createCanSecond({ model: getLanguageModel, gate: featureGate, capability: detectCapability }),
  detectCapability,
  readConcepts: () => readConcepts({ packs: getPacks(), read: (url) => readPackFile(url) }),
};

const ModelServicesContext = createContext<ModelServices>(browserModelServices);

export const ModelServicesProvider = ModelServicesContext.Provider;

export function useModelServices(): ModelServices {
  return useContext(ModelServicesContext);
}
