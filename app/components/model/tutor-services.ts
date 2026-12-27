/**
 * The one place where a screen gets the tutor from. The app puts the real services in once, a test puts fakes in.
 *
 * There is no default: a screen outside the provider is a mistake of ours, and a tutor that says nothing would hide it.
 */
import { createContext, useContext } from 'react';

import type { PracticeDoor, SpeechIn, TalkDrafts, Tutor, TutorNotes } from '#app/lib/ai/tutor/contracts';

export interface TutorServices {
  tutor: Tutor;
  notes: TutorNotes;
  door: PracticeDoor;
  drafts: TalkDrafts;
  speechIn: SpeechIn;
}

export const TutorServicesContext = createContext<TutorServices | null>(null);

export function useTutorServices(): TutorServices {
  const services = useContext(TutorServicesContext);
  if (services === null) throw new Error('This screen stands outside TutorServicesContext.');
  return services;
}
