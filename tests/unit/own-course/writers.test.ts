/** Who wrote a course: how the file keeps it, and how a page names it. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { FAKE_MODELS } from '../../support/fake-model-port';
import { writerSchema, type Writer } from '#app/lib/own-course/format';
import { SHORT_LIST } from '#app/lib/own-course/model-choice';
import { modelName } from '#app/lib/own-course/model-names';
import { isPasted, joinWriters, PASTED_WRITER, shownWriter, writerOf } from '#app/lib/own-course/writers';

const at = (via: Writer['via'], model: string): Writer => ({ via, model });

describe('the name of a model', () => {
  const NAMES = [
    ['claude-sonnet-5-6', 'Claude Sonnet 5.6'],
    ['claude-opus-5-20261001', 'Claude Opus 5'],
    ['gpt-6.2-sol-2026-10-01', 'GPT-6.2 Sol'],
    ['models/gemini-3.8-flash', 'Gemini 3.8 Flash'],
    ['gemini-nano', 'Gemini Nano'],
    ['gemma-4-E4B-it-web@3904d826', 'Gemma 4 E4B'],
    ['gemma4:12b-it-qat', 'Gemma 4 12B'],
    ['google/gemma-4-31b-it', 'Gemma 4 31B'],
    ['mistral-5-flash-2512', 'Mistral 5 Flash'],
    ['mistralai/ministral-8b-2512', 'Ministral 8B'],
    ['qwen3.8:27b', 'Qwen 3.8 27B'],
    ['some-new-model', 'some-new-model'],
  ] as const;
  for (const [id, name] of NAMES) it(`of ${id} is ${name}`, () => assert.equal(modelName(id), name));

  it('is the one of our short list', () => {
    for (const { id, name } of [...SHORT_LIST.advanced, ...SHORT_LIST.fast]) assert.equal(modelName(id), name);
  });
});

describe('a writer in the file of a course', () => {
  it('is always one that the file takes, whatever a server calls its model', () => {
    const ids = [FAKE_MODELS.small.ref.model, 'hf.example.com/team/model.gguf', 'www.evil.com', 'team/@home#1', 'x'.repeat(300), '123456789012', '\u202Eabc', ''];
    for (const model of ids) assert.equal(writerSchema.safeParse(writerOf({ provider: 'ollama', model })).success, true, model);
    assert.deepEqual(writerOf({ provider: 'device', model: FAKE_MODELS.small.ref.model }), at('device', 'gemma-4-E4B-it-web'));
    assert.deepEqual(writerOf({ provider: 'openrouter', model: 'vendor/writer:free' }), at('openrouter', 'vendor/writer:free'));
  });

  it('names several models once each, and a place only when it is the same for all', () => {
    assert.deepEqual(joinWriters([at('ollama', 'a'), at('ollama', 'b'), at('ollama', 'a, c')]), at('ollama', 'a, b, c'));
    assert.deepEqual(joinWriters([at('ollama', 'a'), at('openai', 'b')]), at(null, 'a, b'));
    assert.equal(joinWriters([]), null);
    const long = joinWriters(Array.from({ length: 9 }, (_none, index) => at('openai', `${index}${'x'.repeat(30)}`)));
    assert.equal(writerSchema.safeParse(long).success, true);
  });
});

describe('a writer on a page', () => {
  it('stands on a device, at a provider, or at a place that we cannot name', () => {
    assert.deepEqual(shownWriter(at('device', 'gemma-4-E4B-it-web')), { place: 'device', model: 'Gemma 4 E4B' });
    assert.deepEqual(shownWriter(at('lmstudio', 'gemma4:12b')), { place: 'device', model: 'Gemma 4 12B' });
    assert.deepEqual(shownWriter(at('anthropic', 'claude-sonnet-5-6')), { place: 'provider', model: 'Claude Sonnet 5.6', provider: 'Anthropic' });
    assert.deepEqual(shownWriter(at('custom', 'some-model')), { place: 'unknown', model: 'some-model' });
    assert.deepEqual(shownWriter(at(null, 'openai/gpt-6.2-sol, gemma4:12b')), { place: 'unknown', model: 'GPT-6.2 Sol, Gemma 4 12B' });
  });

  it('is nobody after a paste', () => {
    assert.deepEqual([isPasted(PASTED_WRITER), isPasted(at('openai', 'x'))], [true, false]);
  });
});
