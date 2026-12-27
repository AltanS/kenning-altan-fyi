/**
 * The one place where a screen gets the tutor from. The app puts the real services in once, a test puts fakes in.
 *
 * There is no default: a screen outside the provider is a mistake of ours, and a tutor that says nothing would hide it.
 */
import { createContext, useContext, type ComponentType } from 'react';

import type { PracticeDoor, SpeechIn, TalkDrafts, Tutor, TutorNotes } from '#app/lib/ai/tutor/contracts';

/** The model file that is on its way to this device. Only one is at a time. Owner: SETTINGS. */
export interface ModelArrival {
  /** null: no model file is on its way. The same object until something changes, for useSyncExternalStore. */
  read: () => { doneBytes: number; totalBytes: number; isPaused: boolean } | null;
  subscribe: (listener: () => void) => () => void;
  pause: () => void;
  goOn: () => void;
}

export interface FirstModelSheetProps {
  isOpen: boolean;
  /** Nothing comes back: the screen asks tutor.model() again. */
  onClose: () => void;
}

export interface TutorServices {
  tutor: Tutor;
  notes: TutorNotes;
  door: PracticeDoor;
  drafts: TalkDrafts;
  speechIn: SpeechIn;
  arrival: ModelArrival;
  /** "Who should answer your questions?" Owner: SETTINGS. */
  FirstModelSheet: ComponentType<FirstModelSheetProps>;
}

export const TutorServicesContext = createContext<TutorServices | null>(null);

export function useTutorServices(): TutorServices {
  const services = useContext(TutorServicesContext);
  if (services === null) throw new Error('This screen stands outside TutorServicesContext.');
  return services;
}
