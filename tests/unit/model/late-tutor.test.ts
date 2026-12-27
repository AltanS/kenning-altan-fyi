/**
 * The tutor before its code is there. Every screen draws with it, so what it says at once has to be true, what it says
 * later has to come from the real one, and a question that waits must not be asked twice.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { lateTutor } from '#app/components/model/late-tutor';
import { TutorProvider } from '#app/components/model/tutor-provider';
import { useTutorServices, type ModelArrival, type TutorServices } from '#app/components/model/tutor-services';
import { appAi } from '#app/components/settings/app-ai';
import { setErrorReporter } from '#app/lib/report-error';
import { createFakeAiServices } from '../../support/fake-ai-services';
import { createFakeTutor, FAKE_TUTOR_MODEL } from '../../support/fake-tutor';
import { modulesFrom } from '../shell/module-graph';

const Nothing = (): null => null;

function Screen() {
  return Object.keys(useTutorServices()).join(' ');
}

const ASKED = { family: FAKE_TUTOR_MODEL.family, cls: FAKE_TUTOR_MODEL.cls, move: 'ask-word', lang: 'tr' } as const;
const WORD = { kind: 'word', lang: 'tr', lemma: 'ev', itemId: null, conceptId: null } as const;

const ON_ITS_WAY = { doneBytes: 1, totalBytes: 3, isPaused: false };
const arrival: ModelArrival = { read: () => ON_ITS_WAY, subscribe: () => () => undefined, pause: () => undefined, goOn: () => undefined };

function realServices() {
  const tutor = createFakeTutor({ info: { standing: 'judged', family: '', lang: 'tr', samples: 100, wrong: 2, misfit: 4, readBy: null } });
  const kept: string[] = [];
  const services: TutorServices = {
    tutor,
    notes: { keep: async () => ({ id: 'note-1' }), remove: async (id) => void kept.push(id) },
    door: async () => ({ state: 'no-gap' }),
    drafts: { read: async () => null, write: async () => undefined, clear: async () => undefined },
    speechIn: { status: async () => 'ready', prepare: async () => undefined, listen: async () => '' },
    arrival,
    FirstModelSheet: Nothing,
  };
  return { services, tutor, kept };
}

let reported: string[] = [];
beforeEach(() => {
  reported = [];
  setErrorReporter((cause) => reported.push(String(cause)));
});
afterEach(() => setErrorReporter(null));

describe('the tutor before its code is there', () => {
  it('claims no test and shows no file on its way', () => {
    const { read } = lateTutor({ load: () => new Promise<TutorServices>(() => undefined), FirstModelSheet: Nothing });
    assert.equal(read().tutor.infoOf(ASKED).standing, 'untested');
    assert.equal(read().arrival.read(), null);
  });

  it('keeps a question until the code comes, and asks it once', async () => {
    const { services, tutor } = realServices();
    const waiting: ((services: TutorServices) => void)[] = [];
    const late = lateTutor({ load: () => new Promise((resolve) => void waiting.push(resolve)), FirstModelSheet: Nothing });
    const heard: string[] = [];
    const answers = Promise.all([late.read().tutor.model(), late.read().tutor.ask(WORD, { question: null, onSentence: (text) => heard.push(text) })]);
    assert.deepEqual(tutor.calls, []);
    for (const arrive of waiting) arrive(services);
    const [model, answer] = await answers;
    assert.equal(model, FAKE_TUTOR_MODEL);
    assert.equal(answer.state, 'ok');
    assert.deepEqual(heard, ['A first sentence.', 'A second one.']);
    assert.deepEqual(tutor.calls.map(({ name }) => name), ['model', 'ask']);
  });

  it('tells once when the code is there, and what an effect holds is the same object as before', async () => {
    const { services, kept } = realServices();
    const late = lateTutor({ load: async () => services, FirstModelSheet: Nothing });
    const before = late.read();
    let told = 0;
    const stop = late.subscribe(() => (told += 1));
    late.start();
    await Promise.all([before.notes.remove('note-1'), before.speechIn.status('tr'), before.door({ suggestion: { id: 's', line: 0, said: '', better: '', note: null, changed: [] }, lang: 'tr', consent: { suggestionId: 's', tappedAt: 1 } })]);
    stop();
    const after = late.read();
    assert.equal(told, 1);
    assert.deepEqual(kept, ['note-1']);
    assert.notEqual(after, before);
    for (const part of ['tutor', 'notes', 'door', 'drafts', 'speechIn', 'FirstModelSheet'] as const) assert.equal(after[part], before[part], part);
    assert.equal(after.arrival.read(), ON_ITS_WAY);
    assert.equal(after.tutor.infoOf(ASKED).samples, 100);
  });

  it('reports a code that does not come, tells the caller, and tries again at the next call', async () => {
    const { services } = realServices();
    let isGone = true;
    const load = async (): Promise<TutorServices> => {
      if (isGone) throw new TypeError('gone');
      return services;
    };
    const { read, start } = lateTutor({ load, FirstModelSheet: Nothing });
    start();
    await assert.rejects(read().tutor.model(), /gone/);
    assert.deepEqual(reported, ['TypeError: gone']);
    isGone = false;
    assert.equal(await read().tutor.model(), FAKE_TUTOR_MODEL);
  });

  it('loads nothing of the tutor itself, because it is in the file of the first screen', () => {
    const files = [...modulesFrom('app/components/model/late-tutor.ts').keys()];
    assert.deepEqual(files, ['app/components/model/late-tutor.ts', 'app/lib/report-error.ts']);
  });
});

describe('the provider of the app', () => {
  it('has a whole set of services for the first render of a screen', () => {
    assert.equal(renderToStaticMarkup(createElement(TutorProvider, null, createElement(Screen))), 'tutor notes door drafts speechIn arrival FirstModelSheet');
  });
});

describe('what Settings works with', () => {
  it('comes later than the page, and the page hears of it', () => {
    let told = 0;
    const stop = appAi.subscribe(() => (told += 1));
    assert.equal(appAi.read(), null);
    const ai = createFakeAiServices();
    appAi.give(ai);
    stop();
    assert.equal(appAi.read(), ai);
    assert.equal(told, 1);
  });
});
