/** The device model behind the port: the desk over the real engine, with a worker of the test under it. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Capability } from '#app/lib/ai/contracts';
import { modelIdOf, type DeviceModel } from '#app/lib/ai/lm/device-models';
import { ModelError } from '#app/lib/ai/lm/errors';
import { createDeviceDesk } from '#app/lib/ai/model/adapters/device';
import type { AskRequest, AskResult, ModelInfo } from '#app/lib/ai/model/port';
import { portableSchema } from '#app/lib/ai/model/schema';
import type { DevicePacks } from '#app/lib/packs/client';
import { z } from 'zod';
import { E4B, fakePacks, fileOfPack, flush, setup } from '../model/fakes';

const LAPTOP: Capability = { tier: 'c', reason: 'laptop', webgpu: true, mobile: false, browserTranslator: false, isolated: true, cores: 16, memoryGB: 32, freeBytes: null, persisted: true };
const BIGGER = fileOfPack('lm-gemma-4-12b-gpu');
const REQUEST: AskRequest = { purpose: 'test', system: 'You help.', messages: [{ role: 'user', content: 'Hallo' }], maxTokens: 100, thinking: 'off' };

/** Only these files are on the device. */
function packsWith(...files: DeviceModel[]): DevicePacks {
  const all = fakePacks();
  const here = new Set(['engine-litert', 'engine-wllama', ...files.map(({ packId }) => packId)]);
  return { ...all, installed: async (id) => (here.has(id) ? all.installed(id) : null) };
}

function openDesk({ packs = packsWith(E4B), capability = LAPTOP, stopped = [] }: { packs?: DevicePacks; capability?: Capability; stopped?: string[] } = {}) {
  const kit = setup({ packs });
  let time = 0;
  const desk = createDeviceDesk({
    engine: kit.engine,
    packs,
    capability: async () => capability,
    stopped: async () => stopped,
    now: () => (time += 10),
  });
  return { ...kit, desk };
}

const infoOf = (file: DeviceModel): ModelInfo => ({ id: modelIdOf(file) ?? '', name: null, caps: { schema: 'none', effort: [], canStream: true, canStreamWithSchema: true, contextTokens: file.mostTokens, maxOutputTokens: null }, capsFrom: 'default', price: null, priceFrom: 'free' });

type Kit = ReturnType<typeof openDesk>;

/** Asks, and lets the worker say these words. */
async function answered(kit: Kit, { request = REQUEST, words, end }: { request?: AskRequest; words: string[]; end?: string }): Promise<AskResult> {
  const result = kit.desk.ask(infoOf(E4B), request);
  await flush();
  const job = kit.workers.at(-1)?.jobs.at(-1);
  for (const word of words) job?.token(word);
  job?.finish(end ?? words.join(''));
  return result;
}

const problemOf = (result: AskResult): string | null => (result.ok ? null : result.problem);

describe('the models of this device', () => {
  it('are the files that are here, with their window, and they cost nothing', async () => {
    const check = await openDesk({ packs: packsWith(E4B, BIGGER) }).desk.check();
    assert.ok(check.ok);
    assert.deepEqual(check.models.map(({ id, name, priceFrom, caps }) => [id, name, priceFrom, caps.contextTokens]), [
      ['gemma-4-E4B-it-web@3904d826', 'Gemma 4 E4B', 'free', E4B.mostTokens],
      ['gemma-4-12B-it-gpu@c5906aeb', 'Gemma 4 12B', 'free', BIGGER.mostTokens],
    ]);
  });

  it('are none, for a reason', async () => {
    const reasonOf = async (input: Parameters<typeof openDesk>[0]) => {
      const { desk, workers } = openDesk(input);
      const check = await desk.check();
      assert.equal(workers.length, 0, 'a check started an engine');
      return check.ok ? null : check.problem;
    };
    assert.equal(await reasonOf({ packs: packsWith() }), 'not-installed');
    assert.equal(await reasonOf({ capability: { ...LAPTOP, webgpu: false, isolated: false } }), 'not-supported');
    // A file for the graphics chip helps nobody without one.
    assert.equal(await reasonOf({ capability: { ...LAPTOP, webgpu: false } }), 'not-installed');
    assert.equal(await reasonOf({ stopped: [E4B.packId] }), 'device-failed');
    assert.equal(await reasonOf({ stopped: [E4B.packId], packs: packsWith(E4B, BIGGER) }), null);
  });
});

describe('a question to the device model', () => {
  it('streams its answer, and is free', async () => {
    const kit = openDesk();
    const heard: string[] = [];
    const result = await answered(kit, { request: { ...REQUEST, onDelta: (words) => heard.push(words) }, words: ['Guten', ' Tag'] });
    assert.ok(result.ok);
    assert.deepEqual([result.text, result.finish, result.schemaLevel, result.model], ['Guten Tag', 'stop', null, 'gemma-4-E4B-it-web@3904d826']);
    assert.deepEqual(result.usage, { inputTokens: null, outputTokens: 1, usd: 0, usdFrom: 'free' });
    // The first start of the model is no part of it: the worker counts from the moment it begins to read.
    assert.equal(result.ms.first, 1);
    assert.deepEqual(heard, ['Guten', ' Tag']);
  });

  it('hides thinking that stands in the text', async () => {
    const heard: string[] = [];
    const result = await answered(openDesk(), { request: { ...REQUEST, onDelta: (words) => heard.push(words) }, words: ['<think>so', ' so</think>', 'Ja'] });
    assert.deepEqual([result.ok && result.text, heard.join('')], ['Ja', 'Ja']);
  });

  it('puts a schema into the words, because no field carries one, and takes the fence off', async () => {
    const kit = openDesk();
    const json = { name: 'one', schema: portableSchema(z.object({ word: z.string() })) };
    const result = await answered(kit, { request: { ...REQUEST, json }, words: ['```json\n{"word":"ok"}\n```'] });
    assert.ok(result.ok);
    assert.deepEqual([result.text, result.schemaLevel], ['{"word":"ok"}', 'none']);
    assert.match(kit.workers[0]?.jobs[0]?.job.system ?? '', /You help\.[^]+"word"/u);
  });

  it('is refused before it starts when it does not fit into the window', async () => {
    const kit = openDesk();
    const long = { ...REQUEST, system: 'x'.repeat(3 * E4B.mostTokens) };
    assert.equal(problemOf(await kit.desk.ask(infoOf(E4B), long)), 'too-long');
    assert.equal(kit.workers.length, 0);
  });

  it('leaves the answer only the room that the question leaves', async () => {
    const kit = openDesk();
    await answered(kit, { request: { ...REQUEST, system: 'x'.repeat(3000), maxTokens: 1_000_000 }, words: ['ok'] });
    const asked = kit.workers[0]?.jobs[0]?.job.maxTokens ?? 0;
    assert.ok(asked < E4B.mostTokens - 1000 && asked > E4B.mostTokens - 1100, String(asked));
  });

  it('is stopped by the caller, before and while it runs', async () => {
    const kit = openDesk();
    assert.equal(problemOf(await kit.desk.ask(infoOf(E4B), { ...REQUEST, signal: AbortSignal.abort() })), 'stopped');
    const stop = new AbortController();
    const running = kit.desk.ask(infoOf(E4B), { ...REQUEST, signal: stop.signal });
    await flush();
    stop.abort();
    assert.equal(problemOf(await running), 'stopped');
  });

  it('is cut and not empty when nothing came although room was used up', async () => {
    const kit = openDesk();
    const result = kit.desk.ask(infoOf(E4B), REQUEST);
    await flush();
    kit.workers[0]?.jobs[0]?.end({ text: '', finish: 'length', stats: { ttftMs: 1, tokens: 100, tps: 9 } });
    assert.equal(problemOf(await result), 'cut-off');
  });
});

describe('a device model that cannot answer', () => {
  it('says why in the words of the port', async () => {
    const problemAfter = async (loadError: Error | null, isLockFree = true) => {
      const kit = openDesk();
      Object.assign(kit.options, { loadError, isLockFree });
      return problemOf(await kit.desk.ask(infoOf(E4B), REQUEST));
    };
    assert.equal(await problemAfter(null, false), 'other-tab');
    assert.equal(await problemAfter(new ModelError('evicted', 'gone')), 'not-installed');
    assert.equal(await problemAfter(new Error('Failed to create the engine')), 'device-failed');
    assert.equal(await problemAfter(new RangeError('out of memory')), 'device-failed');
  });

  it('is not here, or was never one of ours', async () => {
    const { desk } = openDesk({ packs: packsWith() });
    assert.equal(problemOf(await desk.ask(infoOf(E4B), REQUEST)), 'not-installed');
    assert.equal(problemOf(await desk.ask({ ...infoOf(E4B), id: 'other@12345678' }, REQUEST)), 'not-installed');
  });

  it('crashed', async () => {
    const kit = openDesk();
    const result = kit.desk.ask(infoOf(E4B), REQUEST);
    await flush();
    kit.workers[0]?.crash();
    assert.equal(problemOf(await result), 'device-failed');
  });
});
