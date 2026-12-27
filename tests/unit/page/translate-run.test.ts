import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { EngineOffer, EngineStatus } from '#app/lib/ai/contracts';
import type { Pair } from '#app/lib/page/pair';
import { readAddress } from '#app/lib/page/fragment';
import { MAX_CHARS, readRequest, type PageRequest } from '#app/lib/page/request';
import { spokenAnswer } from '#app/lib/page/spoken-answer';
import { createTranslateRun, type RunState } from '#app/lib/page/translate-run';
import { EngineError } from '#app/lib/ai/translate/engine-error';
import { createLexicon } from '#app/lib/dictionary/lexicon';
import { setErrorReporter } from '#app/lib/report-error';
import {
  fakeDetect,
  fakeServices,
  MONDAY,
  pageStore,
  PHRASEBOOK,
  restOf,
  type EngineScript,
  type ServicesInput,
} from './fixtures';

const BILL: PageRequest = {
  text: 'Kannst du mir die Rechnung bringen?',
  from: 'de',
  to: 'tr',
  kind: 'sentence',
  written: null,
  needsEngine: true,
};
const CASTLE: PageRequest = { text: 'Schloss', from: 'de', to: 'en', kind: 'word', written: null, needsEngine: false };
const NEEDS: EngineStatus = { state: 'needs-download', bytes: 40_000_000 };

interface Setup extends ServicesInput {
  isOnline?: boolean;
  onWait?: (script: EngineScript) => void;
}

function setUp({
  isOnline = true,
  onWait = () => undefined,
  script = { status: { state: 'ready' } },
  ...input
}: Setup = {}) {
  const store = pageStore({ now: MONDAY });
  const services = fakeServices({ ...input, script });
  const run = createTranslateRun({
    store,
    translator: services.translator,
    lookUp: services.lookUp,
    lexicon: services.lexicon,
    ui: 'en',
    now: () => MONDAY,
    isOnline: () => isOnline,
    wait: async () => onWait(script),
  });
  const steps: RunState[] = [];
  run.subscribe(() => steps.push(run.state()));
  return { store, services, run, steps, end: () => restOf(run) };
}

/** The reason a run stopped with. */
function reasonOf(state: RunState): string {
  assert.equal(state.step, 'stopped');
  return state.step === 'stopped' ? state.reason : '';
}

describe('a sentence', () => {
  it('writes one entry on the page and no word into practice', async () => {
    const script: EngineScript = {
      status: { state: 'ready' },
      translate: () => ({
        text: 'Hesabı getirebilir misin?',
        pivot: { via: 'en', text: 'Can you bring me the bill?' },
        registerUnknown: true,
        weak: true,
      }),
    };
    const { store, run, end } = setUp({ script });
    run.submit(BILL, { state: 'ready' });
    const state = await end();
    assert.ok(state.step === 'sentence');
    assert.deepEqual(state.answer, {
      text: 'Hesabı getirebilir misin?',
      pivot: 'Can you bring me the bill?',
      isWeak: true,
      isRegisterUnknown: true,
      engine: 'bergamot',
      written: null,
    });
    const [entry, ...others] = await store.rows.history.list();
    assert.equal(others.length, 0);
    assert.equal(entry?.id, state.entryId);
    assert.equal(entry?.translation, 'Hesabı getirebilir misin?');
    assert.equal(entry?.pivot, 'Can you bring me the bill?');
    assert.deepEqual(await store.rows.items.list(), []);
    assert.equal(await store.kv.get('sentencesTranslated'), 1);
  });

  it('is one entry when it is asked twice on one day', async () => {
    const { store, run, end } = setUp();
    run.submit(BILL, { state: 'ready' });
    await end();
    run.submit(BILL, { state: 'ready' });
    await end();
    assert.equal((await store.rows.history.list()).length, 1);
  });

  it('is refused when it is too long, and never cut', async () => {
    const { services, run, end } = setUp();
    run.submit({ ...BILL, text: 'a'.repeat(MAX_CHARS + 1) }, { state: 'ready' });
    assert.equal((await end()).step, 'too-long');
    assert.deepEqual(services.translator.calls, []);
  });
});

describe('a sentence of the phrasebook', () => {
  const lexicon = createLexicon(PHRASEBOOK);
  const ask = (text: string): PageRequest =>
    readRequest({ text, pair: { from: 'en', to: 'tr' }, ui: 'en', lexicon, detect: fakeDetect });
  const THE_BILL = 'Could I have the bill, please?';

  it('is answered on a first visit without a network, an engine or a download', async () => {
    const { store, services, run, end } = setUp({ isOnline: false, script: { status: NEEDS } });
    run.submit(ask(THE_BILL), NEEDS);
    const state = await end();
    assert.ok(state.step === 'sentence');
    assert.equal(state.answer.text, 'Hesabı alabilir miyim?');
    assert.deepEqual(state.answer.written, [{ text: 'Hesabı alabilir miyim?' }]);
    assert.equal(state.better, null);
    assert.deepEqual(services.translator.calls, []);
    const [entry, ...others] = await store.rows.history.list();
    assert.equal(others.length, 0);
    assert.equal(entry?.id, state.entryId);
    assert.equal(entry?.kind, 'sentence');
    assert.equal(entry?.translation, 'Hesabı alabilir miyim?');
    assert.equal(entry?.answeredBy, 'list');
    assert.deepEqual(await store.rows.items.list(), []);
  });

  it('reads out both texts and keeps the informal one on the page', async () => {
    const { store, run, end } = setUp();
    run.submit(ask('How are you?'), { state: 'ready' });
    assert.deepEqual(spokenAnswer(await end()), { text: 'Nasılsın? Nasılsınız?', lang: 'tr' });
    assert.equal((await store.rows.history.list())[0]?.translation, 'Nasılsın?');
  });

  it('takes the place of what an engine once said, on the same line of the page', async () => {
    const { store, run, end } = setUp({
      script: { status: { state: 'ready' }, translate: () => ({ text: 'Tasarı alabilir miyim?' }) },
    });
    run.submit({ ...ask(THE_BILL), written: null, needsEngine: true }, { state: 'ready' });
    await end();
    run.open(ask(THE_BILL));
    const state = await end();
    assert.ok(state.step === 'sentence');
    assert.equal(state.answer.text, 'Hesabı alabilir miyim?');
    const [entry, ...others] = await store.rows.history.list();
    assert.equal(others.length, 0);
    assert.equal(entry?.translation, 'Hesabı alabilir miyim?');
    assert.equal(entry?.answeredBy, 'list');
    assert.equal(await store.kv.get('sentencesTranslated'), 1);
  });
});

describe('a word', () => {
  it('writes one entry on the page and one word into practice', async () => {
    const { store, run, end } = setUp({ script: { status: { state: 'unavailable' } } });
    run.submit(CASTLE, { state: 'unavailable' });
    const state = await end();
    assert.ok(state.step === 'word');
    assert.deepEqual(spokenAnswer(state), { text: 'castle, palace; lock', lang: 'en' });
    const [entry] = await store.rows.history.list();
    assert.equal(entry?.kind, 'word');
    assert.equal(entry?.answeredBy, 'list');
    const [item, ...others] = await store.rows.items.list();
    assert.equal(others.length, 0);
    assert.equal(item?.source, 'looked-up');
    assert.equal(item?.entryId, entry?.id);
    assert.equal(item?.context, null);
  });

  it('of the own dictionary file is kept in the part of the entry that never leaves the device', async () => {
    const ownFile = {
      'de-en regenschirm': { headword: 'Regenschirm', translations: ['umbrella'], attribution: 'WikDict' },
    };
    const { store, run, end } = setUp({ ownFile, script: { status: { state: 'unavailable' } } });
    run.submit({ ...CASTLE, text: 'Regenschirm' }, null);
    assert.equal((await end()).step, 'word');
    const [entry] = await store.rows.history.list();
    assert.equal(entry?.translation, null);
    assert.equal(entry?.local?.translationSnapshot, 'umbrella');
  });

  it('stays out of practice when Settings says that only stars count', async () => {
    const { store, run, end } = setUp();
    await store.rows.profile.put({ id: 'me', kind: 'person', activeLang: 'de', explainIn: 'en', lookupsIn: false });
    run.submit(CASTLE, { state: 'ready' });
    await end();
    assert.equal((await store.rows.history.list()).length, 1);
    assert.deepEqual(await store.rows.items.list(), []);
  });
});

describe('the download', () => {
  it('starts inside the tap, before anything else can happen', () => {
    const { services, run } = setUp({ script: { status: NEEDS } });
    run.submit(BILL, NEEDS);
    assert.deepEqual(services.translator.calls, [{ method: 'prepare', text: null, from: 'de', to: 'tr' }]);
    assert.equal(run.state().step, 'getting');
  });

  it('shows its progress and then the answer', async () => {
    const { run, steps, end } = setUp({ script: { status: NEEDS, prepare: async (onProgress) => onProgress(0.5) } });
    run.submit(BILL, NEEDS);
    assert.equal((await end()).step, 'sentence');
    assert.ok(steps.some((state) => state.step === 'getting' && state.progress === 0.5 && state.bytes === 40_000_000));
  });

  it('does not start when the cost was not on the screen', async () => {
    const { services, run, end } = setUp({ script: { status: NEEDS } });
    run.submit(BILL, null);
    assert.equal((await end()).step, 'needs-tap');
    assert.deepEqual(services.translator.calls, []);
  });

  it('does not start when an address is opened', async () => {
    const { services, run, end } = setUp({ script: { status: NEEDS } });
    run.open(BILL);
    assert.equal((await end()).step, 'needs-tap');
    assert.deepEqual(services.translator.calls, []);
  });

  it('stops on Cancel, and what comes later draws nothing', async () => {
    const gate = { open: (): void => undefined };
    const prepare = () => new Promise<void>((resolve) => Object.assign(gate, { open: resolve }));
    const { store, run, end } = setUp({ script: { status: NEEDS, prepare } });
    run.submit(BILL, NEEDS);
    run.cancel();
    gate.open();
    assert.equal((await end()).step, 'idle');
    assert.deepEqual(await store.rows.history.list(), []);
  });

  for (const reason of ['no-room', 'evicted', 'network', 'hash', 'too-little-memory'] as const) {
    it(`names the reason when it ends with ${reason}`, async (test) => {
      setErrorReporter(() => undefined);
      test.after(() => setErrorReporter(null));
      const script: EngineScript = { status: NEEDS };
      script.prepare = async (onProgress) => {
        onProgress(0.4);
        script.status = { state: 'failed', reason };
        throw new Error('stopped');
      };
      const { run, end } = setUp({ script });
      run.submit(BILL, NEEDS);
      const state = await end();
      assert.equal(reasonOf(state), reason);
      assert.ok(state.step === 'stopped' && state.progress === 0.4);
    });
  }

  it('does not say the download stopped when the files are here and the engine did not start', async (test) => {
    setErrorReporter(() => undefined);
    test.after(() => setErrorReporter(null));
    const script: EngineScript = { status: NEEDS };
    script.prepare = async (onProgress) => {
      onProgress(1);
      script.status = { state: 'ready' };
      throw new Error('memory access out of bounds');
    };
    const { run, end } = setUp({ script });
    run.submit(BILL, NEEDS);
    assert.equal(reasonOf(await end()), 'engine');
  });

  it('asks for one more tap when the browser wants a tap of its own', async () => {
    const script: EngineScript = {
      status: NEEDS,
      prepare: async () => {
        throw new EngineError('needs-tap');
      },
    };
    const { run, end } = setUp({ script });
    run.submit(BILL, NEEDS);
    assert.equal((await end()).step, 'needs-tap');
  });

  it('is not tried without a network', async () => {
    const { services, run, end } = setUp({ isOnline: false, script: { status: NEEDS } });
    run.submit(BILL, NEEDS);
    assert.equal(reasonOf(await end()), 'offline');
    assert.deepEqual(services.translator.calls, []);
  });

  it('waits for another tab that gets the same pack', async () => {
    let looks = 0;
    const onWait = (script: EngineScript): void => {
      looks += 1;
      if (looks === 3) script.status = { state: 'ready' };
    };
    const { run, steps, end } = setUp({ onWait, script: { status: { state: 'downloading', reason: 'other-tab' } } });
    run.submit(BILL, { state: 'downloading', reason: 'other-tab' });
    assert.equal((await end()).step, 'sentence');
    assert.ok(steps.some((state) => state.step === 'getting' && state.isElsewhere));
  });
});

describe('a better translation', () => {
  const OFFER: EngineOffer = { engine: 'browser', needs: 'download', bytes: 30_000_000 };

  /** A device whose installed engine answers "first". After `taps` taps the better one answers "better". */
  function better({ taps = 1, prepare }: { taps?: number; prepare?: EngineScript['prepare'] } = {}) {
    const made = { prepared: 0 };
    const script: EngineScript = {
      status: { state: 'ready' },
      prepare: async (onProgress, signal) => {
        made.prepared += 1;
        await prepare?.(onProgress, signal);
      },
      translate: () =>
        made.prepared >= taps ? { text: 'better', engine: 'browser' } : { text: 'first', weak: true, offer: OFFER },
    };
    return setUp({ script });
  }

  it('is an offer beside the answer, and nothing is fetched for it', async () => {
    const { services, run, end } = better();
    run.submit(BILL, { state: 'ready' });
    const state = await end();
    assert.ok(state.step === 'sentence');
    assert.equal(state.answer.text, 'first');
    assert.deepEqual(state.better, { offer: OFFER, progress: null, outcome: null });
    assert.deepEqual(
      services.translator.calls.map((call) => call.method),
      ['translate'],
    );
  });

  it('starts inside the tap, before anything is awaited', async () => {
    const { services, run, end } = better();
    run.submit(BILL, { state: 'ready' });
    await end();
    run.improve();
    assert.equal(services.translator.calls.at(-1)?.method, 'prepare');
  });

  it('takes the place of the answer when it is there, on the same line of the page', async () => {
    const { store, run, steps, end } = better({ prepare: async (onProgress) => onProgress(0.5) });
    run.submit(BILL, { state: 'ready' });
    await end();
    const before = steps.length;
    run.improve();
    const state = await end();
    const waiting = steps.slice(before, -1);
    assert.ok(waiting.some((step) => step.step === 'sentence' && step.better?.progress === 0.5));
    assert.ok(waiting.every((step) => step.step === 'sentence' && step.answer.text === 'first'));
    assert.ok(state.step === 'sentence');
    assert.equal(state.answer.text, 'better');
    assert.equal(state.better, null);
    const [entry, ...others] = await store.rows.history.list();
    assert.equal(others.length, 0);
    assert.equal(entry?.id, state.entryId);
    assert.equal(entry?.translation, 'better');
    assert.equal(entry?.answeredBy, 'browser');
    assert.equal(await store.kv.get('sentencesTranslated'), 1);
  });

  it('stays an offer when the browser wants one more tap', async () => {
    const { run, end } = better({ taps: 2 });
    run.submit(BILL, { state: 'ready' });
    await end();
    run.improve();
    const again = await end();
    assert.ok(again.step === 'sentence');
    assert.equal(again.answer.text, 'first');
    assert.deepEqual(again.better, { offer: OFFER, progress: null, outcome: 'tap-again' });
    run.improve();
    const state = await end();
    assert.ok(state.step === 'sentence' && state.answer.text === 'better');
  });

  it('leaves the answer alone when it cannot be fetched', async (test) => {
    setErrorReporter(() => undefined);
    test.after(() => setErrorReporter(null));
    const { store, run, end } = better({
      prepare: async () => {
        throw new Error('stopped');
      },
    });
    run.submit(BILL, { state: 'ready' });
    await end();
    run.improve();
    const state = await end();
    assert.ok(state.step === 'sentence');
    assert.equal(state.answer.text, 'first');
    assert.equal(state.better?.outcome, 'failed');
    assert.equal((await store.rows.history.list())[0]?.translation, 'first');
  });

  it('does not draw over a new lookup', async () => {
    const gate = { open: (): void => undefined };
    const { run, end } = better({ prepare: () => new Promise((resolve) => Object.assign(gate, { open: resolve })) });
    run.submit(BILL, { state: 'ready' });
    await end();
    run.improve();
    run.submit(CASTLE, { state: 'ready' });
    gate.open();
    assert.equal((await end()).step, 'word');
  });

  it('does not write back an entry that was cleared meanwhile', async () => {
    const { store, run, end } = better();
    run.submit(BILL, { state: 'ready' });
    const state = await end();
    assert.ok(state.step === 'sentence');
    await store.rows.history.remove(state.entryId);
    run.improve();
    await end();
    assert.deepEqual(await store.rows.history.list(), []);
  });
});

describe('an engine that cannot answer', () => {
  it('says so when this browser has none', async () => {
    const { run, end } = setUp({ script: { status: { state: 'unavailable' } } });
    run.submit(BILL, { state: 'unavailable' });
    assert.equal(reasonOf(await end()), 'unsupported');
  });

  it('names the reason that the engine gives while it translates', async (test) => {
    setErrorReporter(() => undefined);
    test.after(() => setErrorReporter(null));
    const { run, end } = setUp({
      script: { status: { state: 'ready' }, translate: () => new EngineError('too-little-memory') },
    });
    run.submit(BILL, { state: 'ready' });
    assert.equal(reasonOf(await end()), 'too-little-memory');
  });

  it('leaves the page as it was when it breaks', async (test) => {
    setErrorReporter(() => undefined);
    test.after(() => setErrorReporter(null));
    const { store, run, end } = setUp({ script: { status: { state: 'ready' }, translate: () => new Error('broken') } });
    run.submit(BILL, { state: 'ready' });
    assert.equal(reasonOf(await end()), 'engine');
    assert.deepEqual(await store.rows.history.list(), []);
  });
});

describe('an address with a text in it', () => {
  const HOME: Pair = { from: 'en', to: 'es' };

  it('opens the search of an old link once the shell moved it into the fragment', async () => {
    const asked = readAddress('#q=Schloss&from=de&to=en', HOME);
    assert.ok(asked);
    const { services, run, end } = setUp();
    run.open(readRequest({ ...asked, ui: 'en', lexicon: await services.lexicon(), detect: fakeDetect }));
    const state = await end();
    assert.ok(state.step === 'word');
    assert.deepEqual([state.request.text, state.request.from, state.request.to], ['Schloss', 'de', 'en']);
  });

  it('finds the language of an old link that names none', () => {
    assert.deepEqual(readAddress('#q=Haus&from=detect', HOME), { text: 'Haus', pair: { from: 'detect', to: 'es' } });
    assert.deepEqual(readAddress('#q=Haus&from=xx&to=yy', HOME), { text: 'Haus', pair: HOME });
  });

  it('keeps every letter of the text', () => {
    assert.equal(readAddress('#q=%C4%B1%C5%9F%C4%B1k+%26+su%3F&from=tr&to=de', HOME)?.text, 'ışık & su?');
  });

  it('is nothing without a text', () => {
    assert.equal(readAddress('', HOME), null);
    assert.equal(readAddress('#q=+', HOME), null);
  });

  it('shows the answer the page still has, and writes nothing new', async () => {
    const { store, services, run, end } = setUp();
    run.submit(BILL, { state: 'ready' });
    await end();
    const before = await store.rows.history.list();
    services.translator.calls.length = 0;
    run.open(BILL);
    const state = await end();
    assert.ok(state.step === 'sentence');
    assert.equal(state.entryId, before[0]?.id);
    assert.deepEqual(services.translator.calls, []);
    assert.deepEqual(await store.rows.history.list(), before);
  });
});
