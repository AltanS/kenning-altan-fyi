/**
 * The parts of the tutor that are still with another hand. Each one is a stand-in that THROWS, so that no screen can
 * take it for the real thing.
 *
 * THE HAND THAT BRINGS A PART puts it here in place of its stand-in and takes the "todo" off its case in
 * tests/unit/model/coming-parts.test.ts. Nothing else changes. The file goes when no stand-in is left.
 */
import type { SpeechIn, TalkDrafts } from '#app/lib/ai/tutor/contracts';

export class NotHereYet extends Error {
  constructor(what: string) {
    super('Not here yet: ' + what);
    this.name = 'NotHereYet';
  }
}

export interface ComingParts {
  /** PRACTICE: `talkDrafts` of app/lib/store/talk-draft.ts, with the name of the open database. */
  talkDrafts: (database: string) => TalkDrafts;
  /** PRACTICE: `createSpeechIn` of app/lib/ai/speech-in.ts. */
  createSpeechIn: () => SpeechIn;
}

const missing = (what: string) => (): Promise<never> => Promise.reject(new NotHereYet(what));

const noDrafts = missing('the kept talk (PRACTICE)');
const noSpeech = missing('speech in (PRACTICE)');

export const COMING_PARTS: ComingParts = {
  talkDrafts: () => ({ read: noDrafts, write: noDrafts, clear: noDrafts }),
  createSpeechIn: () => ({ status: noSpeech, prepare: noSpeech, listen: noSpeech }),
};
