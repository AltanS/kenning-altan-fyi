/** What the screens say about the two models of a learner: whether they can be asked, what they cost, where a wish goes. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ConnectionState, ConnectionView, Place, ProviderId, Roles } from '#app/lib/ai/model/port';
import {
  hasKeyWithoutLimit,
  isFree,
  isOneModel,
  leftUsdOf,
  readCourseModels,
  smallWriterOf,
  staysConnected,
  usesDeviceEngine,
  windowNoteOf,
  wishRouteOf,
  type CourseModels,
  type KeptValues,
} from '#app/lib/own-course/course-models';
import { guessMinutes, windowTokens } from '#app/lib/own-course/estimate';
import { refName } from '#app/lib/own-course/model-facts';
import { createFakeModelPort, FAKE_MODELS } from '../../support/fake-model-port';
import { connectionsWith, DEVICE_ONLY, MODELS } from './fixtures';

const KEPT: KeptValues = { limitUsd: 2, probes: {}, classes: {} };

interface Input {
  roles: Partial<Roles>;
  states?: Record<string, ConnectionState>;
  kept?: Partial<KeptValues>;
}

const read = ({ roles, states, kept }: Input): Promise<CourseModels> =>
  readCourseModels({ port: createFakeModelPort([]), connections: connectionsWith(roles, states) }, { ...KEPT, ...kept });

describe('the models that write a course', () => {
  it('are the two roles of the learner', async () => {
    const models = await read({ roles: MODELS });

    assert.deepEqual([models.chosen, models.reach, isOneModel(models), isFree(models)], [MODELS, 'ready', false, false]);
    assert.equal(models.facts.advanced?.provider, 'anthropic');
  });

  it('are one model twice when only one role is set, and the model of the tutor is not taken for it', async () => {
    const one = await read({ roles: { fast: MODELS.fast } });
    assert.deepEqual([one.chosen, isOneModel(one)], [{ advanced: MODELS.fast, fast: MODELS.fast }, true]);

    const none = await read({ roles: { tutor: MODELS.fast } });
    assert.deepEqual([none.chosen, none.reach], [null, 'none']);
  });

  it('cannot be asked without a key, or without their connection', async () => {
    const noKey = await read({ roles: MODELS, states: { openrouter: { state: 'needs-key' } } });
    assert.equal(noKey.reach, 'needs-key');

    const gone = await read({ roles: { ...MODELS, advanced: { connectionId: 'gone', model: 'm' } } });
    assert.deepEqual([gone.reach, gone.facts.advanced], ['none', null]);
  });

  it('can be asked at a connection that failed before', async () => {
    const models = await read({ roles: MODELS, states: { anthropic: { state: 'problem', problem: 'unreachable' } } });
    assert.equal(models.reach, 'ready');
  });
});

describe('a small writer', () => {
  it('gets a warning, with the minutes when both speeds are known and it costs nothing', async () => {
    const speed = { at: 0, schema: null, streams: true, thinkingOff: true, firstMs: 100, tokensPerSecond: 20, problem: null };
    const timed = await read({ roles: DEVICE_ONLY, kept: { probes: { [refName(DEVICE_ONLY.advanced)]: speed } } });

    assert.equal(isFree(timed), true);
    const minutes = smallWriterOf(timed, 3)?.minutes;
    assert.equal(minutes, guessMinutes({ speeds: { advanced: 20, fast: 20 }, parts: 3, writer: 'small' }));
    assert.ok((minutes ?? 0) > 10);
    assert.deepEqual(smallWriterOf(await read({ roles: DEVICE_ONLY }), 3), { minutes: null });
    assert.equal(smallWriterOf(await read({ roles: MODELS }), 3), null);
  });

  it('is the one that the learner calls small', async () => {
    const models = await read({ roles: MODELS, kept: { classes: { [refName(MODELS.advanced)]: 'small' } } });
    // It costs money, so the sentence that says "no money" is not for it.
    assert.deepEqual(smallWriterOf(models, 3), { minutes: null });
  });
});

const AT = {
  device: { provider: 'device', place: 'device', baseUrl: null, label: 'This device' },
  ollama: { provider: 'ollama', place: 'this-computer', baseUrl: 'http://localhost:11434/v1', label: 'Ollama' },
  nas: { provider: 'custom', place: 'home-network', baseUrl: 'http://192.168.1.10:11434/v1', label: '192.168.1.10:11434' },
  typed: { provider: 'custom', place: 'address', baseUrl: 'https://ai.example.org/v1', label: 'ai.example.org' },
  router: { provider: 'openrouter', place: 'cloud', baseUrl: 'https://openrouter.ai/api/v1', label: 'OpenRouter' },
  mistral: { provider: 'mistral', place: 'cloud', baseUrl: 'https://api.mistral.ai/v1', label: 'Mistral' },
} as const satisfies Record<string, Pick<ConnectionView, 'provider' | 'place' | 'baseUrl' | 'label'>>;

const views = Object.entries(AT).map(([id, view]): ConnectionView =>
  Object.assign(structuredClone(FAKE_MODELS.middle.connection), view, { id, status: { state: 'ready', account: null, isKeyKept: false, models: 1 } as const }),
);

const routeOf = (advanced: string, fast: string, model = 'm') => wishRouteOf({ advanced: { connectionId: advanced, model }, fast: { connectionId: fast, model } }, views);

describe('where a wish goes', () => {
  it('names everybody who reads it, and OpenRouter with the company of the model', () => {
    assert.deepEqual(routeOf('router', 'router', 'anthropic/claude-sonnet-5.6'), { way: 'away', names: ['OpenRouter', 'Anthropic'] });
    assert.deepEqual(routeOf('router', 'mistral', 'somebody/new'), { way: 'away', names: ['OpenRouter', 'Mistral'] });
    assert.deepEqual(routeOf('typed', 'typed'), { way: 'away', names: ['ai.example.org'] });
  });

  it('never says "nothing leaves this device" when one of the two is away', () => {
    assert.deepEqual(routeOf('device', 'mistral'), { way: 'away', names: ['Mistral'] });
  });

  it('says the place at home that is farther away', () => {
    assert.deepEqual(routeOf('device', 'device'), { way: 'home', key: 'where.on-device', names: [] });
    assert.deepEqual(routeOf('device', 'ollama'), { way: 'home', key: 'where.on-computer', names: ['Ollama'] });
    assert.deepEqual(routeOf('nas', 'ollama'), { way: 'home', key: 'where.on-network', names: ['192.168.1.10:11434', 'Ollama'] });
  });

  it('says nothing about a connection that is gone', () => assert.equal(routeOf('gone', 'ollama'), null));
});

function factsAt({ provider, place, contextTokens }: { provider: ProviderId; place: Place; contextTokens: number | null }): Pick<CourseModels, 'facts'> {
  const { info } = FAKE_MODELS.middle;
  const facts = { provider, place, cls: 'middle' as const, info: { ...info, caps: { ...info.caps, contextTokens } } };
  return { facts: { advanced: facts, fast: facts } };
}

describe('the window of the writer', () => {
  it('is a question to the learner only where we cannot read it and it can be small', () => {
    const tokens = windowTokens('middle');
    assert.deepEqual(windowNoteOf(factsAt({ provider: 'ollama', place: 'this-computer', contextTokens: null })), { tokens, has: null });
    assert.equal(windowNoteOf(factsAt({ provider: 'openrouter', place: 'cloud', contextTokens: null })), null);
  });

  it('is said to be too small when it is', () => {
    assert.deepEqual(windowNoteOf(factsAt({ provider: 'device', place: 'device', contextTokens: 2048 })), { tokens: windowTokens('middle'), has: 2048 });
    assert.equal(windowNoteOf(factsAt({ provider: 'ollama', place: 'this-computer', contextTokens: 100_000 })), null);
  });
});

describe('what a closed tab ends', () => {
  const connections = async (states: Record<string, ConnectionState>) => (await read({ roles: MODELS, states })).connections;
  const memoryOnly: ConnectionState = { state: 'ready', account: { limitUsd: null, leftUsd: 0, endsAt: null }, isKeyKept: false, models: 1 };

  it('is the connection whose key is not kept, and never a model at home', async () => {
    assert.equal(staysConnected(MODELS, await connections({})), true);
    assert.equal(staysConnected(MODELS, await connections({ anthropic: memoryOnly })), false);
    assert.equal(staysConnected(DEVICE_ONLY, await connections({ device: { state: 'unchecked', since: null } })), true);
  });

  it('says a key without a limit, and what is left on one', async () => {
    const found = await connections({ anthropic: memoryOnly });
    assert.equal(hasKeyWithoutLimit(MODELS, found), true);
    assert.equal(hasKeyWithoutLimit(MODELS, await connections({})), false);
    assert.equal(leftUsdOf(found.find(({ provider }) => provider === 'anthropic') ?? null), 0);
  });

  it('is a run on the engine of the device, as long as the tab is out of sight', async () => {
    assert.deepEqual([usesDeviceEngine(DEVICE_ONLY, await connections({})), usesDeviceEngine(MODELS, await connections({}))], [true, false]);
  });
});
