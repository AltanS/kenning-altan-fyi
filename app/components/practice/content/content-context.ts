/** Hands the content of this device to the screens. A provider replaces it, for a harness without packs. */
import { createContext, useContext } from 'react';

import { getPacks, getTranslator } from '#app/lib/ai/device';
import { deviceLearning } from '#app/lib/page/device-services';
import type { Store } from '#app/lib/store/ports';
import { useStore } from '#app/lib/store/use-live';
import { createContentSource, type ContentSource, type ReadBack } from './content-source';
import { courseOfferOf } from './course-offer';
import { thisBrowser } from './this-browser';

/** It never starts a download: a translator that is not on the device reads nothing back. */
const readBack: ReadBack = async ({ text, from, to }) => {
  const translator = getTranslator();
  if ((await translator.status(from, to)).state !== 'ready') return null;
  return (await translator.translate({ text, from, to })).text;
};

const made = new WeakMap<Store, ContentSource>();

/** Made at the first use and once per store, so a course is prepared once for all screens. */
function deviceSource(store: Store): ContentSource {
  const known =
    made.get(store) ??
    createContentSource({
      learning: deviceLearning(store),
      offer: courseOfferOf(getPacks()),
      device: thisBrowser,
      readBack,
    });
  made.set(store, known);
  return known;
}

const ContentContext = createContext<ContentSource | null>(null);

export const PracticeContentProvider = ContentContext.Provider;

export function useContentSource(): ContentSource {
  const store = useStore();
  return useContext(ContentContext) ?? deviceSource(store);
}
