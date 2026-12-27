/** Speaking on this device or not at all: no call may start without `processLocally`. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createSpeechIn, SpeechInError, type Recognition, type RecognitionApi } from '#app/lib/ai/speech-in';

type Listeners = Parameters<Recognition['addEventListener']>;
type PackOptions = Parameters<NonNullable<RecognitionApi['available']>>[0];
type EventFields = { error: string } | { results: { transcript: string }[][] };
type PackState = 'available' | 'downloadable' | 'downloading' | 'unavailable';

interface BrowserOptions {
  pack?: PackState;
  installs?: boolean;
  /** false: Chrome after a silence. It never says that it has ended. */
  endsOnStop?: boolean;
}

/** A browser that hears what the test says. */
function fakeBrowser({ pack = 'available', installs = true, endsOnStop = true }: BrowserOptions = {}) {
  const asked: PackOptions[] = [];
  const started: { lang: string; processLocally?: boolean }[] = [];
  const events = new EventTarget();
  const emit = (name: string, fields?: EventFields): void => {
    events.dispatchEvent(Object.assign(new Event(name), fields));
  };
  class Fake {
    static available = async (options: PackOptions): Promise<PackState> => {
      asked.push(options);
      return pack;
    };
    static install = async (options: PackOptions): Promise<boolean> => {
      asked.push(options);
      return installs;
    };
    lang = '';
    processLocally = false;
    continuous = false;
    interimResults = false;
    start(): void {
      started.push({ lang: this.lang, processLocally: this.processLocally });
    }
    stop(): void {
      if (endsOnStop) emit('end');
    }
    addEventListener(...[name, listener]: Listeners): void {
      // SAFETY: every event comes from `emit`, and the tests hand it the fields that this name has.
      events.addEventListener(name, listener as EventListener);
    }
  }
  const hears = (...pieces: string[]) => emit('result', { results: pieces.map((transcript) => [{ transcript }]) });
  // SAFETY: it has every member of the port. Only the two generics of the listener do not line up.
  const Api = Fake as RecognitionApi;
  return { Api, asked, started, emit, hears };
}

const speechWith = (Api: RecognitionApi | undefined) => createSpeechIn(() => Api);

describe('speaking into a field', () => {
  it('is only there when the browser can do it on this device', async () => {
    assert.equal(await speechWith(undefined).status('de'), 'no');
    for (const [pack, status] of [
      ['available', 'ready'],
      ['downloadable', 'needs-download'],
      ['downloading', 'needs-download'],
      ['unavailable', 'no'],
    ] as const) {
      const browser = fakeBrowser({ pack });
      assert.equal(await speechWith(browser.Api).status('tr'), status);
      assert.deepEqual(browser.asked, [{ langs: ['tr-TR'], processLocally: true }]);
    }
  });

  it('is not there in a browser that has recognition and cannot say where it runs', async () => {
    class ServerOnly extends EventTarget {
      lang = '';
      continuous = false;
      interimResults = false;
      start(): void {
        assert.fail('the voice would go to a server');
      }
      stop(): void {}
    }
    // SAFETY: a browser like that is what this test is about: no `available` and no `processLocally`.
    const speech = speechWith(ServerOnly as RecognitionApi);
    assert.equal(await speech.status('de'), 'no');
    await assert.rejects(speech.listen('de', { signal: new AbortController().signal }), SpeechInError);
  });

  it('gets the file of one language, and says when it did not come', async () => {
    const browser = fakeBrowser({ pack: 'downloadable' });
    await speechWith(browser.Api).prepare('es');
    assert.deepEqual(browser.asked, [{ langs: ['es-ES'], processLocally: true }]);
    await assert.rejects(speechWith(fakeBrowser({ installs: false }).Api).prepare('es'), { reason: 'failed' });
  });

  it('starts on this device, tells every reading, and gives the last one when the learner stops', async () => {
    const { Api, started, hears } = fakeBrowser();
    const stop = new AbortController();
    const partial: string[] = [];
    const heard = speechWith(Api).listen('de', { signal: stop.signal, onPartial: (text) => partial.push(text) });
    hears('Nächstes');
    hears('Nächstes Wochenende', ' fahre ich');
    stop.abort();
    assert.equal(await heard, 'Nächstes Wochenende fahre ich');
    assert.deepEqual(partial, ['Nächstes', 'Nächstes Wochenende fahre ich']);
    assert.deepEqual(started, [{ lang: 'de-DE', processLocally: true }]);
  });

  it('ends after the tap on Stop too when the browser does not end by itself', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { Api, hears } = fakeBrowser({ endsOnStop: false });
    const stop = new AbortController();
    const partial: string[] = [];
    const heard = speechWith(Api).listen('de', { signal: stop.signal, onPartial: (text) => partial.push(text) });
    hears('Ich habe');
    stop.abort();
    hears('Ich habe Zeit');
    t.mock.timers.tick(1000);
    assert.equal(await heard, 'Ich habe Zeit');
    hears('too late for the field');
    assert.deepEqual(partial, ['Ich habe', 'Ich habe Zeit']);
  });

  it('takes silence as nothing, and a refused microphone as a refusal', async () => {
    const silent = fakeBrowser();
    const nothing = speechWith(silent.Api).listen('de', { signal: new AbortController().signal });
    silent.emit('error', { error: 'no-speech' });
    silent.emit('end');
    assert.equal(await nothing, '');

    const closed = fakeBrowser();
    const refused = speechWith(closed.Api).listen('de', { signal: new AbortController().signal });
    closed.emit('error', { error: 'not-allowed' });
    await assert.rejects(refused, { reason: 'denied' });
  });
});
