import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { EngineReason, EngineStatus, GenerateRequest, GenerateResult, LanguageModel } from '#app/lib/ai/contracts';
import { createMoreExamples, type Phrase } from '#app/lib/ai/features/more-examples';
import { ModelError } from '#app/lib/ai/lm/errors';

interface Script {
  text?: string;
  finish?: GenerateResult['finish'];
  state?: EngineStatus['state'];
  reason?: EngineReason;
  failure?: ModelError;
  onGenerate?: () => void;
}

function fakeModel(script: Script = {}) {
  const asked: GenerateRequest[] = [];
  const model: LanguageModel = {
    modelId: 'fake@1',
    runtime: 'litert',
    status: async () => ({ state: script.state ?? 'ready', reason: script.reason }),
    load: async () => {},
    async generate(request) {
      asked.push(request);
      script.onGenerate?.();
      if (script.failure) throw script.failure;
      const stats = { ttftMs: 1, tokens: 1, tps: 1 };
      return { text: script.text ?? '', finish: script.finish ?? 'stop', stats };
    },
    unload: async () => {},
  };
  return { model, asked };
}

const PHRASE: Phrase = { text: 'warten auf', meaning: 'to wait for', pattern: /wart\p{L}* auf/iu };
const ANSWER = 'Ich warte auf den Bus.\nWarte auf mich!';
const REQUEST = { lang: 'de', phrase: PHRASE, own: 'Wir warten auf den Zug.' } as const;

function feature(script: Script = { text: ANSWER }) {
  const { model, asked } = fakeModel(script);
  return { more: createMoreExamples({ model: async () => model }), asked };
}

describe('more examples, open', () => {
  it('is there for a model that nobody has tested, and says that nobody has read it', async () => {
    assert.deepEqual(await feature().more.open('de'), { unread: true });
    assert.deepEqual(await feature().more.open('es'), { unread: true });
  });

  it('shows no control with no model or wrong files', async () => {
    const none = createMoreExamples({ model: async () => null });
    assert.equal(await none.open('de'), null);
    assert.equal(await feature({ state: 'failed', reason: 'evicted' }).more.open('de'), null);
  });

  it('has no prompt for Turkish', async () => {
    const { more, asked } = feature();
    assert.equal(await more.open('tr'), null);
    assert.deepEqual(await more.examples({ ...REQUEST, lang: 'tr' }), { state: 'absent' });
    assert.equal(asked.length, 0);
  });
});

describe('more examples, sentences', () => {
  it('sends the tested prompt and returns one note per sentence', async () => {
    const { more, asked } = feature();
    assert.deepEqual(await more.examples(REQUEST), {
      state: 'ok',
      modelId: 'fake@1',
      unread: true,
      value: [
        { kind: 'example', words: ['warten auf'], text: 'Ich warte auf den Bus.' },
        { kind: 'example', words: ['warten auf'], text: 'Warte auf mich!' },
      ],
    });
    const [request] = asked;
    assert.equal(
      request.system,
      'Write two short German sentences that use the given phrase, for a learner at level A2.\n' +
        'Write what people really say in daily life. Every sentence must be complete, correct and make sense. Do not add words like "now" or "today" only to make a sentence longer.\n' +
        '"Mein", "dein" and "unser" must fit the person: "ich ... mein", "wir ... unser". Food "schmeckt", it does not "gefällt".\n' +
        'One sentence per line. No numbers, no translation, no other text.',
    );
    assert.deepEqual(request.messages, [
      { role: 'user', content: 'Phrase: Angst haben vor (to be afraid of)' },
      { role: 'assistant', content: 'Mein Sohn hat Angst vor Hunden.\nHast du Angst vor der Prüfung?' },
      { role: 'user', content: 'Phrase: warten auf (to wait for)' },
    ]);
    assert.equal(request.maxTokens, 50);
    assert.equal(request.temperature, 0);
  });

  it('refuses an answer that only repeats the sentence of the reader', async () => {
    const answer = await feature({ text: REQUEST.own }).more.examples(REQUEST);
    assert.deepEqual(answer, { state: 'refused', failure: 'repeat' });
  });

  it('drops the sentence that the token limit cut', async () => {
    const script: Script = { text: 'Ich warte auf den Bus.\nWartest du auf', finish: 'length' };
    const answer = await feature(script).more.examples(REQUEST);
    assert.equal(answer.state, 'ok');
    assert.deepEqual(answer.state === 'ok' && answer.value.map((note) => note.text), ['Ich warte auf den Bus.']);
  });

  it('is absent without the files of the model, and tells stopped from another tab', async () => {
    assert.deepEqual(await feature({ state: 'needs-download' }).more.examples(REQUEST), { state: 'absent' });
    assert.deepEqual(await feature({ finish: 'abort' }).more.examples(REQUEST), { state: 'stopped' });
    const elsewhere = feature({ failure: new ModelError('other-tab', 'held') }).more;
    assert.deepEqual(await elsewhere.examples(REQUEST), { state: 'other-tab' });
  });

  it('throws when the caller aborts', async () => {
    const controller = new AbortController();
    const { more } = feature({ finish: 'abort', onGenerate: () => controller.abort() });
    await assert.rejects(more.examples({ ...REQUEST, signal: controller.signal }), { name: 'AbortError' });
  });
});
