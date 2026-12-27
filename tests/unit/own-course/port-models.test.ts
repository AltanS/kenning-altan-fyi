/** The port between the maker and the page: every question gets an answer, and "Stop" gets to the router. */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import type { AskRequest } from '#app/lib/ai/model/port';
import type { MakerPort } from '#app/lib/own-course/model-facts';
import { answerOverPort, askOverPort } from '#app/lib/own-course/worker/port-models';
import { setErrorReporter } from '#app/lib/report-error';
import { createFakeModelPort, FAKE_MODELS, type FakeScript } from '../../support/fake-model-port';
import { makerPortOver } from './fixtures';

const REQUEST: AskRequest = { purpose: 'plan', system: 's', messages: [{ role: 'user', content: 'u' }], maxTokens: 100, thinking: 'low' };
const { ref } = FAKE_MODELS.capable;

let close = (): void => undefined;

afterEach(() => {
  close();
  setErrorReporter(null);
});

function linked(models: MakerPort): MakerPort {
  const { port1, port2 } = new MessageChannel();
  close = answerOverPort(port1, models);
  return askOverPort(port2);
}

function overFake(script: FakeScript) {
  const port = createFakeModelPort(script);
  return { port, maker: linked(makerPortOver(port)) };
}

const never = () => new Promise<never>(() => undefined);
const broken = () => Promise.reject(new Error('a mistake of ours'));

describe('the port of the maker', () => {
  it('gives each answer to the question it belongs to', async () => {
    const { maker, port } = overFake(async ({ request: { purpose } }) => {
      if (purpose === 'slow') await new Promise((resolve) => setTimeout(resolve, 10));
      return { text: purpose };
    });

    const answers = await Promise.all(['slow', 'quick'].map((purpose) => maker.ask(ref, { ...REQUEST, purpose })));

    assert.deepEqual(answers.map((answer) => (answer.ok ? answer.text : answer.problem)), ['slow', 'quick']);
    assert.deepEqual(port.asked[0]?.request.messages, REQUEST.messages);
  });

  it('brings the facts about a model, and null for one that is gone', async () => {
    const { maker } = overFake([]);

    const facts = await maker.about(ref);

    assert.deepEqual([facts?.provider, facts?.place, facts?.cls, facts?.info], ['anthropic', 'cloud', 'capable', FAKE_MODELS.capable.info]);
    assert.equal(await maker.about({ connectionId: 'gone', model: 'm' }), null);
  });

  it('brings the word list of the language that was asked for, and null while it is not here', async () => {
    const word = { kind: 'noun', lemma: 'ev', also: [], article: null, gender: null, forms: ['ev|ler|'] } as const;
    const { ask, about } = makerPortOver(createFakeModelPort([]));
    const maker = linked({ ask, about, words: async (lang) => (lang === 'tr' ? [{ ...word, also: [], forms: [...word.forms] }] : null) });

    assert.deepEqual((await maker.words('tr'))?.map(({ lemma }) => lemma), ['ev']);
    assert.equal(await maker.words('de'), null);
  });

  it('stops a question in the router, also one that was stopped before it began', async () => {
    const { maker } = overFake(never);
    const controller = new AbortController();
    const answer = maker.ask(ref, { ...REQUEST, signal: controller.signal });
    controller.abort();

    for (const stopped of [await answer, await maker.ask(ref, { ...REQUEST, signal: controller.signal })]) {
      assert.deepEqual([stopped.ok, !stopped.ok && stopped.problem], [false, 'stopped']);
    }
  });

  it('answers also when the page has a mistake, and says that the question may have been paid', async () => {
    const reports: string[] = [];
    setErrorReporter((cause) => reports.push(String(cause)));
    const maker = linked({ ask: broken, about: broken, words: broken });

    const answer = await maker.ask(ref, REQUEST);

    assert.deepEqual([answer.ok, !answer.ok && answer.problem, !answer.ok && answer.mayHaveRun], [false, 'failed', true]);
    assert.equal(await maker.about(ref), null);
    assert.equal(await maker.words('tr'), null);
    assert.equal(reports.length, 3);
  });

  it('ends every question when the page lets go of the maker', async () => {
    let signal: AbortSignal | undefined;
    const isAsked = new Promise<void>((resolve) => {
      const maker = linked({
        ask: (_ref, request) => {
          signal = request.signal;
          resolve();
          return never();
        },
        about: never,
        words: never,
      });
      void maker.ask(ref, REQUEST);
    });
    await isAsked;

    close();

    assert.equal(signal?.aborted, true);
  });
});
