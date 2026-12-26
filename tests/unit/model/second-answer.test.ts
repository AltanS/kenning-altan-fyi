import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type {
  EngineStatus,
  FeatureGate,
  GateContext,
  GateDecision,
  GenerateResult,
  LanguageModel,
  SecondRequest,
} from '#app/lib/ai/contracts';
import { createSecondAnswer, type SecondAnswerDeps } from '#app/lib/ai/features/translate';
import { ModelError, type ModelRequest } from '#app/lib/ai/lm/client';

const SOURCE = 'Ich habe den Termin beim Zahnarzt auf Donnerstag verschoben.';
const FIRST = 'Dişçi randevusunu Perşembe gününe aldım.';
const GOOD = 'Dişçi randevumu Perşembe gününe erteledim.';

const request: SecondRequest = { text: SOURCE, first: FIRST, from: 'de', to: 'tr' };

interface Kit {
  decision?: GateDecision;
  status?: EngineStatus;
  answer?: (call: ModelRequest) => Partial<GenerateResult> | Error;
  deps?: Partial<SecondAnswerDeps>;
}

function kit({ decision = 'open', status = { state: 'ready' }, answer = () => ({ text: GOOD }), deps = {} }: Kit = {}) {
  const calls: ModelRequest[] = [];
  const asked: GateContext[] = [];
  const model: LanguageModel = {
    modelId: 'm@1',
    runtime: 'litert',
    status: async () => status,
    load: async () => assert.fail('the second answer must not load by itself'),
    unload: async () => {},
    async generate(call) {
      calls.push(call);
      const out = answer(call);
      if (out instanceof Error) throw out;
      return { text: '', finish: 'stop', stats: { ttftMs: 0, tokens: 0, tps: 0 }, ...out };
    },
  };
  const gate: FeatureGate = {
    decide(context) {
      asked.push(context);
      return decision;
    },
  };
  const second = createSecondAnswer({
    model: async () => model,
    gate,
    choice: async () => ({ first: ['bergamot'], second: 'model', weak: [] }),
    now: () => 0,
    ...deps,
  });
  return { second, calls, asked };
}

describe('the second answer', () => {
  it('is a marked second translation', async () => {
    const { second, calls, asked } = kit();
    assert.deepEqual(await second(request), {
      state: 'ok',
      unread: false,
      result: { text: GOOD, engine: 'model', role: 'second', weak: false, pivot: null, registerUnknown: false, ms: 0 },
    });
    assert.deepEqual(asked, [{ modelId: 'm@1', feature: 'translate', target: 'tr', source: 'de' }]);
    const [call] = calls;
    assert.equal(call?.background, true);
    assert.equal(call.temperature, 0);
    assert.equal(call.maxTokens, Math.ceil(SOURCE.length / 2) + 40);
    assert.match(call.system, /^You are a professional translator between German and Turkish\. Keep the meaning/);
    assert.equal(
      call.messages[0]?.content,
      `Translate from German to Turkish. Reply with the translation only.\n\n${SOURCE}`,
    );
  });

  it('turns the languages round for the way back', async () => {
    const { second, calls } = kit({ answer: () => ({ text: 'Ich habe den Zahnarzttermin auf Donnerstag verlegt.' }) });
    await second({ text: GOOD, first: 'x', from: 'tr', to: 'de' });
    assert.match(calls[0]?.system ?? '', /between Turkish and German\. .*German du is Turkish sen/);
    assert.match(calls[0]?.messages[0]?.content ?? '', /^Translate from Turkish to German\./);
  });

  it('says unread in the preview', async () => {
    const answer = await kit({ decision: 'unread' }).second(request);
    assert.equal(answer.state === 'ok' && answer.unread, true);
  });

  const absent: [string, Kit, Partial<SecondRequest>][] = [
    ['the same language', {}, { to: 'de' }],
    ['a pair with no prompt', {}, { to: 'en' }],
    ['no choice', { deps: { choice: async () => null } }, {}],
    ['no second engine', { deps: { choice: async () => ({ first: [], second: null, weak: [] }) } }, {}],
    ['no model', { deps: { model: async () => null } }, {}],
    ['a closed gate', { decision: 'closed' }, {}],
    ['a model to download', { status: { state: 'needs-download' } }, {}],
    ['a model in another tab', { status: { state: 'failed', reason: 'other-tab' } }, {}],
    ['a model that broke', { answer: () => new ModelError(null, 'crash') }, {}],
    ['an unload in between', { answer: () => ({ text: 'Dişçi', finish: 'abort' }) }, {}],
  ];
  for (const [name, options, over] of absent) {
    it(`is absent for ${name}`, async () => {
      assert.deepEqual(await kit(options).second({ ...request, ...over }), { state: 'absent' });
    });
  }

  it('passes on an error that is not the model', async () => {
    await assert.rejects(kit({ answer: () => new TypeError('bug') }).second(request), TypeError);
  });

  it('is refused by the guard and at the token limit', async () => {
    const guarded = await kit({ answer: () => ({ text: 'Ja.' }) }).second(request);
    assert.deepEqual(guarded, { state: 'refused', failure: 'length-ratio' });
    const cut = await kit({ answer: () => ({ text: GOOD, finish: 'length' }) }).second(request);
    assert.deepEqual(cut, { state: 'refused', failure: 'too-long' });
  });

  it('is the same when only spaces, quotes, the last mark or case differ', async () => {
    const { second } = kit({ answer: () => ({ text: '“DİŞÇİ  randevumu Perşembe gününe erteledim”' }) });
    assert.deepEqual(await second({ ...request, first: GOOD }), { state: 'same' });
  });

  it('goes paragraph by paragraph above 600 characters and keeps the breaks', async () => {
    const paragraph = 'Am Samstag wollen wir auf dem Markt frisches Gemüse kaufen. '.repeat(6).trim();
    const turkish = 'Cumartesi günü pazardan taze sebze alacağız. '.repeat(6).trim();
    const { second, calls } = kit({ answer: () => ({ text: turkish }) });
    const answer = await second({ ...request, text: `${paragraph}\n\n${paragraph}` });
    assert.equal(answer.state === 'ok' && answer.result.text, `${turkish}\n\n${turkish}`);
    assert.equal(calls.length, 2);
    assert.equal(calls[0]?.maxTokens, Math.ceil(paragraph.length / 2) + 40);
  });

  it('caps the tokens at 400', async () => {
    const { second, calls } = kit();
    await second({ ...request, text: 'a'.repeat(900) });
    assert.equal(calls[0]?.maxTokens, 400);
  });

  it('rejects with the reason of the abort', async () => {
    const controller = new AbortController();
    const { second } = kit({
      answer: () => {
        controller.abort(new Error('new typing'));
        return { text: 'Di', finish: 'abort' };
      },
    });
    await assert.rejects(second({ ...request, signal: controller.signal }), /new typing/);
  });
});
