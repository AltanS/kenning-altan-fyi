/** The services of the translate page and the notebook, put together from what this device has. */
import { detectLanguage } from '#app/lib/ai/detect';
import { getPacks, getSpeech, getTranslator } from '#app/lib/ai/device';
import type { Speech } from '#app/lib/ai/contracts';
import { BUILD } from '#app/lib/build-info';
import { openDeviceStorage } from '#app/lib/local-dictionary/device-storage';
import { appLang } from '#app/lib/page/app-lang';
import { createContentPacks } from '#app/lib/page/content-packs';
import { readDeviceEntry } from '#app/lib/page/device-entry';
import { createLearning, type Learning } from '#app/lib/page/learning';
import { createPageServices, type PageServices } from '#app/lib/page/services';
import type { Store } from '#app/lib/store/ports';

const NO_VOICE: Speech = { localVoices: async () => [], speak: async () => undefined, cancel: () => undefined };

const learning = new WeakMap<Store, Learning>();

/** The content packs and the planner, one of each per store. Practice takes them from here too. Only in the browser. */
export function deviceLearning(store: Store): Learning {
  const known =
    learning.get(store) ??
    createLearning({
      store,
      buildTime: Date.parse(BUILD.builtAt),
      content: createContentPacks({
        packs: getPacks(),
        isOnline: () => navigator.onLine,
        now: Date.now,
        wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      }),
    });
  learning.set(store, known);
  return known;
}

const made = new WeakMap<Store, PageServices>();

function make(store: Store): PageServices {
  const { content, planner } = deviceLearning(store);
  return createPageServices({
    translator: getTranslator(),
    speech: getSpeech() ?? NO_VOICE,
    course: content.course,
    detect: detectLanguage,
    planToday: planner.planToday,
    appLang,
    lexiconPack: content.lexiconPack,
    isLexiconComing: content.isLexiconComing,
    deviceEntry: (query) => readDeviceEntry(openDeviceStorage(), query),
  });
}

/** One set per store, so the word list is read once for all screens. Only in the browser. */
export function devicePageServices(store: Store): PageServices {
  const known = made.get(store) ?? make(store);
  made.set(store, known);
  return known;
}
