/**
 * Everything of a page that asks a model or talks about one, put together once: the model layer, what Settings works
 * with, and the tutor. tutor-provider.tsx loads this file after the first text.
 *
 * It starts no gate, asks nobody and downloads nothing.
 */
import { createAiServices } from '#app/components/settings/ai-services';
import { appAi } from '#app/components/settings/app-ai';
import { createSpeechIn } from '#app/lib/ai/speech-in';
import { infoOf } from '#app/lib/ai/tutor/results';
import { devicePageServices } from '#app/lib/page/device-services';
import { startModels } from '#app/lib/shell/start-models';
import { OPEN_DATABASE } from '#app/lib/store/app-device';
import { appStore } from '#app/lib/store/app-store';
import { talkDrafts } from '#app/lib/store/talk-draft';
import { explainCopy } from './explain-copy';
import { createFirstModelSheet } from './first-model-sheet';
import { createTutorContent } from './tutor-content';
import { createTutorParts } from './tutor-parts';
import type { TutorServices } from './tutor-services';

export function startAi(): TutorServices {
  const { port, connections, browserModel } = startModels();
  const ai = createAiServices({ connections, info: port.info, infoOf, browserModel });
  appAi.give(ai);

  const { course, lexicon, translator } = devicePageServices(appStore);
  const parts = createTutorParts({
    store: appStore,
    port,
    content: createTutorContent({ store: appStore, course, lexicon }),
    translate: async (asked) => (await translator.translate(asked)).text,
    copy: explainCopy,
    now: Date.now,
  });
  return {
    ...parts,
    drafts: talkDrafts(OPEN_DATABASE),
    speechIn: createSpeechIn(),
    arrival: ai.download,
    FirstModelSheet: createFirstModelSheet(ai),
  };
}
