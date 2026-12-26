import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type {
  EngineReason,
  EngineStatus,
  GateContext,
  GateDecision,
  GenerateRequest,
  GenerateResult,
  LanguageModel,
} from '#app/lib/ai/contracts';
import { createExplainSentence, type PartsRequest } from '#app/lib/ai/features/explain-sentence';
import { ModelError } from '#app/lib/ai/lm/errors';
import { LANGS } from '#app/lib/lang';
import { z } from 'zod';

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

const ANSWER = 'Mir ist kalt = I am cold\nich ziehe ... an = I am putting on\neine Jacke = a jacket';
const REQUEST: PartsRequest = {
  sentence: 'Mir ist kalt, ich ziehe eine Jacke an.',
  lang: 'de',
  translation: 'I am cold, I am putting on a jacket.',
  translationLang: 'en',
};

function feature(script: Script = { text: ANSWER }, decision: GateDecision = 'open') {
  const { model, asked } = fakeModel(script);
  const contexts: GateContext[] = [];
  const explain = createExplainSentence({
    model: async () => model,
    gate: {
      decide(context) {
        contexts.push(context);
        return decision;
      },
    },
  });
  return { explain, asked, contexts };
}

describe('explain sentence, open', () => {
  it('asks the gate about the language of the sentence and of the translation', async () => {
    const { explain, contexts } = feature();
    assert.deepEqual(await explain.open(REQUEST), { unread: false });
    assert.deepEqual(contexts, [{ modelId: 'fake@1', feature: 'explain-sentence', target: 'de', source: 'en' }]);
  });

  it('says unread in the staging preview', async () => {
    assert.deepEqual(await feature({}, 'unread').explain.open(REQUEST), { unread: true });
  });

  it('shows no control with a closed gate, no model, wrong files or a pair without a prompt', async () => {
    assert.equal(await feature({}, 'closed').explain.open(REQUEST), null);
    const none = createExplainSentence({ model: async () => null, gate: { decide: () => 'open' } });
    assert.equal(await none.open(REQUEST), null);
    assert.equal(await feature({ state: 'failed', reason: 'hash' }).explain.open(REQUEST), null);
    assert.equal(await feature({ state: 'needs-download' }).explain.open(REQUEST), null);
    assert.equal(await feature().explain.open({ lang: 'en', translationLang: 'es' }), null);
    assert.equal(await feature().explain.open({ lang: 'de', translationLang: 'de' }), null);
  });

  it('has a prompt for every measured pair and the turned around one', async () => {
    const pairs = ['de-en', 'es-en', 'es-de', 'en-de', 'tr-en', 'tr-de', 'de-tr', 'en-tr'] as const;
    const { explain } = feature();
    for (const pair of pairs) {
      const [lang, translationLang] = pair.split('-').map((code) => z.enum(LANGS).parse(code));
      assert.notEqual(await explain.open({ lang, translationLang }), null, pair);
    }
  });
});

describe('explain sentence, parts', () => {
  it('sends the tested prompt and returns the parts as notes', async () => {
    const { explain, asked } = feature();
    const answer = await explain.parts(REQUEST);
    assert.deepEqual(answer, {
      state: 'ok',
      modelId: 'fake@1',
      unread: false,
      value: [
        { kind: 'part', words: ['Mir ist kalt'], text: 'I am cold' },
        { kind: 'part', words: ['ich ziehe ... an'], text: 'I am putting on' },
        { kind: 'part', words: ['eine Jacke'], text: 'a jacket' },
      ],
    });
    const [request] = asked;
    assert.equal(
      request.system,
      'You match the parts of a sentence with the parts of its translation.\n' +
        'Write one line for each part: words copied from the German sentence = words copied from the English sentence\n' +
        'Keep words together that only make sense together, for example a verb with its preposition or a fixed phrase. If a verb is split, write both parts with ... between them.\n' +
        'Copy exactly. Write at most 6 lines. Write nothing else.',
    );
    assert.deepEqual(request.messages, [
      {
        role: 'user',
        content: 'German: Mir ist kalt, ich ziehe eine Jacke an.\nEnglish: I am cold, I am putting on a jacket.',
      },
      { role: 'assistant', content: ANSWER },
      {
        role: 'user',
        content: 'German: Mir ist kalt, ich ziehe eine Jacke an.\nEnglish: I am cold, I am putting on a jacket.',
      },
    ]);
    assert.equal(request.maxTokens, 110);
    assert.equal(request.temperature, 0);
  });

  it('turns the worked example around for English into Turkish', async () => {
    const { explain, asked } = feature();
    await explain.parts({ sentence: 'I am hungry.', lang: 'en', translation: 'Açım.', translationLang: 'tr' });
    assert.deepEqual(asked[0].messages.slice(0, 2), [
      {
        role: 'user',
        content: 'English: I am cold, I am putting on my jacket.\nTurkish: Üşüyorum, ceketimi giyiyorum.',
      },
      { role: 'assistant', content: 'I am cold = Üşüyorum\nI am putting on = giyiyorum\nmy jacket = ceketimi' },
    ]);
  });

  it('refuses a long sentence without asking the model', async () => {
    const { explain, asked } = feature();
    const answer = await explain.parts({ ...REQUEST, sentence: 'a'.repeat(201) });
    assert.deepEqual(answer, { state: 'refused', failure: 'too-long' });
    assert.equal(asked.length, 0);
    await explain.parts({ ...REQUEST, sentence: 'a'.repeat(200) });
    assert.equal(asked.length, 1);
  });

  it('drops the line that the token limit cut, and only then', async () => {
    const cut = `${ANSWER}\neine`;
    assert.equal((await feature({ text: cut, finish: 'length' }).explain.parts(REQUEST)).state, 'ok');
    assert.deepEqual(await feature({ text: cut }).explain.parts(REQUEST), { state: 'refused', failure: 'empty' });
  });

  it('refuses the whole answer for an empty side', async () => {
    const answer = await feature({ text: `${ANSWER}\nJacke =` }).explain.parts(REQUEST);
    assert.deepEqual(answer, { state: 'refused', failure: 'empty' });
  });

  it('is absent with a closed gate and asks nothing', async () => {
    const { explain, asked } = feature({ text: ANSWER }, 'closed');
    assert.deepEqual(await explain.parts(REQUEST), { state: 'absent' });
    assert.equal(asked.length, 0);
  });

  it('tells a stopped model from a model in another tab', async () => {
    const stopped = feature({ finish: 'abort' }).explain;
    assert.deepEqual(await stopped.parts(REQUEST), { state: 'stopped' });
    const broken = feature({ failure: new ModelError('device-lost', 'gone') }).explain;
    assert.deepEqual(await broken.parts(REQUEST), { state: 'stopped' });
    const elsewhere = feature({ failure: new ModelError('other-tab', 'held') }).explain;
    assert.deepEqual(await elsewhere.parts(REQUEST), { state: 'other-tab' });
  });

  it('throws when the caller aborts', async () => {
    const controller = new AbortController();
    const { explain } = feature({ finish: 'abort', onGenerate: () => controller.abort() });
    await assert.rejects(explain.parts({ ...REQUEST, signal: controller.signal }), { name: 'AbortError' });
  });
});
