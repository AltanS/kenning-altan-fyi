import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createSpeech, type SynthPort, type UtterancePort } from '#app/lib/ai/speech';
import { settle } from './support';

function voice(name: string, lang: string, localService = true): SpeechSynthesisVoice {
  return { name, lang, localService, default: false, voiceURI: name };
}

const VOICES = [
  voice('remote', 'de-DE', false),
  voice('swiss', 'de-CH'),
  voice('german', 'de_DE'),
  voice('en', 'en-US'),
];

class Utterance extends EventTarget implements UtterancePort {
  voice: SpeechSynthesisVoice | null = null;
  lang = '';
  rate = 0;
  constructor(readonly text: string) {
    super();
  }
}

function setup(initial = VOICES, wait: (ms: number) => Promise<void> = () => new Promise(() => {})) {
  let voices = initial;
  const events = new EventTarget();
  const spoken: Utterance[] = [];
  let cancelled = 0;
  const synth: SynthPort<Utterance> = {
    getVoices: () => voices,
    speak: (utterance) => void spoken.push(utterance),
    cancel: () => void (cancelled += 1),
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  };
  const arrive = (): void => {
    voices = VOICES;
    events.dispatchEvent(new Event('voiceschanged'));
  };
  return { speech: createSpeech(synth, Utterance, wait), spoken, arrive, cancelled: () => cancelled };
}

describe('speech', () => {
  it('lists local voices only, the home region first', async () => {
    const ids = (await setup().speech.localVoices('de')).map((found) => found.id);
    assert.deepEqual(ids, ['german', 'swiss']);
  });

  it('waits for the voices', async () => {
    const { speech, arrive } = setup([]);
    const asked = speech.localVoices('de');
    await settle();
    arrive();
    assert.equal((await asked).length, 2);
  });

  it('gives up on the voices after 2.5 seconds', async () => {
    const waited: number[] = [];
    const { speech } = setup([], async (ms) => void waited.push(ms));
    assert.deepEqual(await speech.localVoices('de'), []);
    assert.deepEqual(waited, [2500]);
  });

  it('resolves at the end of the sentence', async () => {
    const { speech, spoken } = setup();
    let done = false;
    const run = speech.speak('Hallo', 'de', { rate: 0.8 }).then(() => (done = true));
    await settle();
    assert.equal(done, false);
    assert.deepEqual([spoken[0]?.voice?.name, spoken[0]?.rate], ['german', 0.8]);
    spoken[0]?.dispatchEvent(new Event('end'));
    await run;
  });

  it('rejects with no local voice', async () => {
    const { speech, spoken } = setup();
    await assert.rejects(speech.speak('Hola', 'es'), /no local voice/u);
    assert.equal(spoken.length, 0);
  });

  it('rejects when the device fails', async () => {
    const { speech, spoken } = setup();
    const run = speech.speak('Hallo', 'de');
    await settle();
    spoken[0]?.dispatchEvent(new Event('error'));
    await assert.rejects(run, /could not speak/u);
  });

  it('ends on cancel, also before the voice was found', async () => {
    const { speech, spoken, cancelled } = setup();
    const running = speech.speak('Hallo', 'de');
    await settle();
    speech.cancel();
    await running;
    assert.equal(cancelled(), 1);
    const early = speech.speak('Hallo', 'de');
    speech.cancel();
    await early;
    assert.equal(spoken.length, 1);
  });
});
