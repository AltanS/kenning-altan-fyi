/**
 * Speech output with the voices of the device. Only voices that report as local: a remote voice would send the
 * text away, and this layer promises that nothing leaves the device.
 */
import type { Speech } from '#app/lib/ai/contracts';
import { deferred } from '#app/lib/ai/translate/deferred';
import type { Lang } from '#app/lib/lang';

export interface UtterancePort {
  voice: SpeechSynthesisVoice | null;
  lang: string;
  rate: number;
  addEventListener(type: 'end' | 'error', listener: () => void): void;
}

export interface SynthPort<Utterance> {
  getVoices(): SpeechSynthesisVoice[];
  speak(utterance: Utterance): void;
  cancel(): void;
  addEventListener(type: 'voiceschanged', listener: () => void): void;
  removeEventListener(type: 'voiceschanged', listener: () => void): void;
}

const VOICES_TIMEOUT_MS = 2500;

const HOME_REGION = { en: 'en-us', de: 'de-de', tr: 'tr-tr', es: 'es-es' } satisfies Record<Lang, string>;

/** Android writes "de_DE". */
function tagOf(voice: SpeechSynthesisVoice): string {
  return voice.lang.replaceAll('_', '-').toLowerCase();
}

function rank(voice: SpeechSynthesisVoice, lang: Lang): number {
  return (tagOf(voice) === HOME_REGION[lang] ? 2 : 0) + (voice.default ? 1 : 0);
}

export function createSpeech<Utterance extends UtterancePort>(
  synth: SynthPort<Utterance>,
  Utterance: new (text: string) => Utterance,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Speech {
  /** Ends the promises of speak() on a cancel. Not every browser fires an event then. */
  const running = new Set<() => void>();
  let cancels = 0;

  /** Chrome fills the list late and says so with an event. */
  async function allVoices(): Promise<SpeechSynthesisVoice[]> {
    if (synth.getVoices().length > 0) return synth.getVoices();
    const changed = deferred();
    const listener = (): void => changed.resolve();
    synth.addEventListener('voiceschanged', listener);
    await Promise.race([changed.promise, wait(VOICES_TIMEOUT_MS)]);
    synth.removeEventListener('voiceschanged', listener);
    return synth.getVoices();
  }

  async function localFor(lang: Lang): Promise<SpeechSynthesisVoice[]> {
    const voices = await allVoices();
    return voices
      .filter((voice) => voice.localService && tagOf(voice).split('-')[0] === lang)
      .toSorted((a, b) => rank(b, lang) - rank(a, lang));
  }

  return {
    async localVoices(lang) {
      return (await localFor(lang)).map((voice) => ({ id: voice.voiceURI, name: voice.name }));
    },
    async speak(text, lang, opts) {
      const startedAt = cancels;
      const [voice] = await localFor(lang);
      if (cancels !== startedAt) return;
      if (voice === undefined) throw new Error(`This device has no local voice for "${lang}"`);
      const utterance = new Utterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = opts?.rate ?? 1;
      const spoken = deferred();
      const finish = (): void => spoken.resolve();
      utterance.addEventListener('end', finish);
      utterance.addEventListener('error', () => spoken.reject(new Error(`The device could not speak "${lang}"`)));
      running.add(finish);
      synth.speak(utterance);
      try {
        await spoken.promise;
      } finally {
        running.delete(finish);
      }
    },
    cancel() {
      cancels += 1;
      // Resolve first: the browser reports a cancelled utterance as an error.
      for (const finish of running) finish();
      synth.cancel();
    },
  };
}
