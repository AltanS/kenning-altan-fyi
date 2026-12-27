/**
 * Speaking into the field of a talk, with the browser's own recognition ON THIS DEVICE or not at all (ruling L4-5).
 * Without `processLocally` a browser may send the voice to a server, so nothing here starts without it.
 *
 * The browser fetches one file per language, once, and only from a tap. It hides an installed one until this site has
 * asked for it, so the first answer is 'needs-download' for everybody. We ask for no `quality`: Chrome 156 has its
 * language files only for the lowest one, and says "unavailable" to a higher wish.
 */
import type { SpeechIn } from '#app/lib/ai/tutor/contracts';
import type { Lang } from '#app/lib/lang';

interface PackOptions {
  langs: string[];
  processLocally: true;
}

type PackState = 'available' | 'downloadable' | 'downloading' | 'unavailable';

interface HeardEvent extends Event {
  readonly results: ArrayLike<ArrayLike<{ readonly transcript: string }>>;
}

interface FailedEvent extends Event {
  readonly error: string;
}

interface RecognitionEvents {
  result: HeardEvent;
  error: FailedEvent;
  end: Event;
}

/** The part of the Web Speech API that this file uses. TypeScript does not know it. */
export interface Recognition {
  lang: string;
  processLocally?: boolean;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  addEventListener<Name extends keyof RecognitionEvents>(
    name: Name,
    listener: (event: RecognitionEvents[Name]) => void,
  ): void;
}

export interface RecognitionApi {
  new (): Recognition;
  available?(options: PackOptions): Promise<PackState>;
  install?(options: PackOptions): Promise<boolean>;
}

declare global {
  var SpeechRecognition: RecognitionApi | undefined;
  var webkitSpeechRecognition: RecognitionApi | undefined;
}

/** 'denied': the learner has said no to the microphone. 'failed': everything else. */
export class SpeechInError extends Error {
  constructor(readonly reason: 'denied' | 'failed') {
    super(`Speech in: ${reason}`);
    this.name = 'SpeechInError';
  }
}

const TAGS = { de: 'de-DE', en: 'en-US', es: 'es-ES', tr: 'tr-TR' } as const satisfies Record<Lang, string>;

/**
 * So long the browser may still read the last words after stop(). Chrome 156 never says "end" when it heard nothing,
 * and does not take abort() after stop(), so the wait is ours. The microphone is closed by then.
 */
const LAST_WORDS_MS = 1000;

const optionsFor = (lang: Lang): PackOptions => ({ langs: [TAGS[lang]], processLocally: true });

const DENIED: ReadonlySet<string> = new Set(['not-allowed', 'service-not-allowed']);
/** Silence, or the learner's own stop. What was heard until then stands. */
const HARMLESS: ReadonlySet<string> = new Set(['no-speech', 'aborted']);

const browserApi = (): RecognitionApi | undefined => globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;

/** The pieces come in turn, each with its best reading first. An unfinished last piece counts too. */
function textOf({ results }: HeardEvent): string {
  return Array.from(results, (result) => result[0]?.transcript.trim() ?? '')
    .filter((piece) => piece !== '')
    .join(' ');
}

export function createSpeechIn(readApi: () => RecognitionApi | undefined = browserApi): SpeechIn {
  return {
    async status(lang) {
      const state = await readApi()?.available?.(optionsFor(lang));
      if (state === 'available') return 'ready';
      return state === 'downloadable' || state === 'downloading' ? 'needs-download' : 'no';
    },
    async prepare(lang, { signal } = {}) {
      const hasFile = await readApi()?.install?.(optionsFor(lang));
      signal?.throwIfAborted();
      if (hasFile !== true) throw new SpeechInError('failed');
    },
    async listen(lang, { signal, onPartial }) {
      const Api = readApi();
      if (Api === undefined) throw new SpeechInError('failed');
      const recognition = new Api();
      // A browser without this switch would use its server, and would not say so.
      if (!('processLocally' in recognition)) throw new SpeechInError('failed');
      recognition.lang = TAGS[lang];
      recognition.processLocally = true;
      recognition.continuous = true;
      recognition.interimResults = true;
      if (signal.aborted) return '';

      return new Promise((resolve, reject) => {
        let heard = '';
        let isOver = false;
        let lastWords: ReturnType<typeof setTimeout> | undefined;
        const finish = (): void => {
          isOver = true;
          signal.removeEventListener('abort', stop);
          clearTimeout(lastWords);
          resolve(heard);
        };
        function stop(): void {
          recognition.stop();
          lastWords = setTimeout(finish, LAST_WORDS_MS);
        }
        recognition.addEventListener('result', (event) => {
          // The field belongs to the learner again.
          if (isOver) return;
          heard = textOf(event);
          onPartial?.(heard);
        });
        recognition.addEventListener('error', ({ error }) => {
          if (HARMLESS.has(error)) return;
          reject(new SpeechInError(DENIED.has(error) ? 'denied' : 'failed'));
        });
        recognition.addEventListener('end', finish);
        signal.addEventListener('abort', stop, { once: true });
        recognition.start();
      });
    },
  };
}
