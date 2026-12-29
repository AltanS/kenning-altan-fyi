/**
 * The services of the tutor, before their code is there.
 *
 * The model layer, the prompts and the sheets are large, and nobody needs them to read the first screen. So every
 * screen gets these stand-ins at once, and each call waits for the real ones, which come after the first text
 * (`lib/shell/late-part.ts`).
 *
 * WHAT A SCREEN HOLDS IN AN EFFECT STAYS THE SAME OBJECT when the code arrives, or a question that waits for it would
 * be stopped and asked again. Only the object around the parts is another one then, so everybody who reads it draws again.
 */
import type { ComponentType } from 'react';

import type { Tutor } from '#app/lib/ai/tutor/contracts';
import { reportError } from '#app/lib/report-error';
import type { FirstModelSheetProps, ModelArrival, TutorServices } from './tutor-services';

/** Nothing can be on its way before the code that fetches it is there. */
const NO_ARRIVAL: ModelArrival = { read: () => null, subscribe: () => () => undefined, pause: () => undefined, goOn: () => undefined };

/** The one answer of the tutor that a screen reads while it draws. Our tests are not read yet, so none is claimed. */
const notReadYet: Tutor['infoOf'] = ({ family, lang }) => ({ standing: 'untested', family, lang, samples: null, wrong: null, misfit: null, readBy: null });

export interface LateTutor {
  read: () => TutorServices;
  subscribe: (onChange: () => void) => () => void;
  /** Fetches the real ones without waiting for a call. */
  start: () => void;
}

export interface LateTutorInput {
  load: () => Promise<TutorServices>;
  /** Draws nothing until its code is there. */
  FirstModelSheet: ComponentType<FirstModelSheetProps>;
}

export function lateTutor({ load, FirstModelSheet }: LateTutorInput): LateTutor {
  const listeners = new Set<() => void>();
  let real: TutorServices | null = null;

  async function arrived(): Promise<TutorServices> {
    if (real !== null) return real;
    const loaded = await load();
    // Several calls can wait for the same code. The first one tells.
    if (real !== null) return real;
    real = loaded;
    services = { ...services, arrival: loaded.arrival };
    for (const listener of listeners) listener();
    return loaded;
  }
  const tutor = async (): Promise<Tutor> => (await arrived()).tutor;

  let services: TutorServices = {
    tutor: {
      infoOf: (asked) => (real === null ? notReadYet(asked) : real.tutor.infoOf(asked)),
      model: async () => (await tutor()).model(),
      capableModel: async () => (await tutor()).capableModel(),
      written: async (...asked) => (await tutor()).written(...asked),
      ask: async (...asked) => (await tutor()).ask(...asked),
      sentenceParts: async (...asked) => (await tutor()).sentenceParts(...asked),
      moreExamples: async (...asked) => (await tutor()).moreExamples(...asked),
      secondTranslation: async (...asked) => (await tutor()).secondTranslation(...asked),
      checkTranslation: async (...asked) => (await tutor()).checkTranslation(...asked),
      exploreEntry: async (...asked) => (await tutor()).exploreEntry(...asked),
      secondLook: async (...asked) => (await tutor()).secondLook(...asked),
      openTalk: async (...asked) => (await tutor()).openTalk(...asked),
      week: async (...asked) => (await tutor()).week(...asked),
      courseWish: async (...asked) => (await tutor()).courseWish(...asked),
    },
    notes: {
      keep: async (...asked) => (await arrived()).notes.keep(...asked),
      remove: async (...asked) => (await arrived()).notes.remove(...asked),
    },
    door: async (...asked) => (await arrived()).door(...asked),
    drafts: {
      read: async () => (await arrived()).drafts.read(),
      write: async (...asked) => (await arrived()).drafts.write(...asked),
      clear: async () => (await arrived()).drafts.clear(),
    },
    speechIn: {
      status: async (...asked) => (await arrived()).speechIn.status(...asked),
      prepare: async (...asked) => (await arrived()).speechIn.prepare(...asked),
      listen: async (...asked) => (await arrived()).speechIn.listen(...asked),
    },
    arrival: NO_ARRIVAL,
    FirstModelSheet,
  };

  return {
    read: () => services,
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    start: () => void arrived().catch((cause: Error) => reportError(cause, { operation: 'load-tutor' })),
  };
}
