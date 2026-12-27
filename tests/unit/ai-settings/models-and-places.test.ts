/** The sheet of a role: which models it shows first, what it says about them, and which one stands chosen. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { deviceRows } from '#app/components/settings/ai-device-model';
import { mayBeCapable, modelOptions, othersOf, type ListedModel } from '#app/components/settings/ai-models';
import { connectionName } from '#app/components/settings/ai-names';
import { courseHint, firstChoice, placeChoices, type PlaceChoice } from '#app/components/settings/ai-places';
import { modelPrice } from '#app/components/settings/ai-prices';
import { modelName } from '#app/lib/ai/model/names';
import type { ConnectionView, Role } from '#app/lib/ai/model/port';
import { fakeInfoOf, fileModel } from '../../support/fake-ai-services';
import { fakeInfo, fakeView, NO_ROLES } from '../../support/fake-connections';

const E4B = 'lm-gemma-4-e4b-web';
const CLAUDE = ['claude-haiku-5-5', 'claude-opus-5-6', 'claude-sonnet-5-6'];
const listed = (ids: readonly string[]): ListedModel[] => ids.map((id) => fakeInfo(id));

function options(role: Role, { ids, place = 'cloud' }: { ids: readonly string[]; place?: ConnectionView['place'] }) {
  return modelOptions({ role, place, models: listed(ids), lang: 'tr', infoOf: fakeInfoOf });
}
const tested = (list: ReturnType<typeof options>): string[] => list.filter(({ isTested }) => isTested).map(({ name }) => name);

describe('the models of a place', () => {
  it('begin with the ones that we have tested, under our own names', () => {
    assert.deepEqual(tested(options('advanced', { ids: CLAUDE })), ['Claude Sonnet 5.6', 'Claude Opus 5.6']);
    assert.deepEqual(tested(options('tutor', { ids: CLAUDE })), ['Claude Sonnet 5.6', 'Claude Opus 5.6']);
    assert.deepEqual(tested(options('fast', { ids: ['google/gemini-3.8-flash', 'x/y'] })), ['Gemini 3.8 Flash']);
  });

  it('do not call a model of the learner tested for a course', () => {
    assert.deepEqual(tested(options('fast', { ids: ['gemma-4-e4b-it'], place: 'this-computer' })), []);
  });

  it('are searched when there are many, and the chosen one stays in sight', () => {
    const many = options('tutor', { ids: Array.from({ length: 40 }, (_, at) => 'vendor/model-' + String(at)) });
    assert.deepEqual([othersOf(many, { filter: '', chosen: null }).shown.length, othersOf(many, { filter: '', chosen: null }).hasFilter], [0, true]);
    assert.deepEqual(othersOf(many, { filter: ' MODEL-39 ', chosen: 'vendor/model-1' }).shown.map(({ name }) => name), ['vendor/model-1', 'vendor/model-39']);
    assert.equal(othersOf(many, { filter: 'no such', chosen: null }).isNoMatch, true);
    const few = othersOf(options('tutor', { ids: ['a', 'b'] }), { filter: '', chosen: null });
    assert.deepEqual([few.shown.length, few.hasFilter], [2, false]);
  });

  it('may be called capable only where we know nothing, and not on this device', () => {
    const [unknown] = options('tutor', { ids: ['some-model'] });
    const [sonnet] = options('tutor', { ids: ['claude-sonnet-5-6'] });
    assert.ok(unknown !== undefined && sonnet !== undefined);
    assert.equal(mayBeCapable({ option: unknown, place: 'address' }), true);
    assert.equal(mayBeCapable({ option: unknown, place: 'device' }), false);
    assert.equal(mayBeCapable({ option: sonnet, place: 'cloud' }), false);
  });
});

describe('a price', () => {
  const price = { prompt: 2e-6, completion: 1e-5 };

  it('is per hundred questions for the tutor and per course for the others', () => {
    assert.equal(modelPrice('tutor', { price, priceFrom: 'provider' }).kind, 'questions');
    assert.equal(modelPrice('fast', { price, priceFrom: 'provider' }).kind, 'course');
  });

  it('is never shown as nothing when it is small or not known', () => {
    assert.deepEqual(modelPrice('tutor', { price: { prompt: 1e-12, completion: 1e-12 }, priceFrom: 'provider' }), { kind: 'questions', usd: 0.01 });
    assert.deepEqual(modelPrice('tutor', { price: null, priceFrom: 'unknown' }), { kind: 'unknown' });
    assert.deepEqual(modelPrice('advanced', { price: null, priceFrom: 'free' }), { kind: 'free' });
  });
});

const keys = (input: Parameters<typeof placeChoices>[0]) => placeChoices(input).map(({ key }) => key);

describe('the places of a role', () => {
  const cloud = fakeView({ provider: 'openrouter' });
  const rows = deviceRows({ offers: [], listed: new Set(), states: new Map([[E4B, { state: 'ready', version: '1' }]]), failed: [], arriving: null });

  it('are this device with its files, this browser and every connection', () => {
    assert.deepEqual(keys({ connections: [cloud], rows, hasBrowserModel: true }), ['device', 'browser', cloud.id]);
    assert.deepEqual(keys({ connections: [cloud], rows: [], hasBrowserModel: false }), [cloud.id]);
    const device = fakeView({ provider: 'device' });
    const [first] = placeChoices({ connections: [cloud, device], rows, hasBrowserModel: false });
    assert.equal(first?.connection?.id, device.id);
    assert.deepEqual(first?.files?.map(({ id }) => id), [fileModel(E4B)]);
  });

  it('start at the model in use, else at the first that we have tested, else at the only one', () => {
    const place: PlaceChoice = { key: cloud.id, connection: cloud, files: null };
    const claude = options('tutor', { ids: CLAUDE });
    assert.equal(firstChoice(claude, { current: { connectionId: cloud.id, model: 'claude-haiku-5-5' }, place }), 'claude-haiku-5-5');
    assert.equal(firstChoice(claude, { current: null, place }), 'claude-sonnet-5-6');
    assert.equal(firstChoice(options('tutor', { ids: ['only'] }), { current: null, place }), 'only');
    assert.equal(firstChoice(options('tutor', { ids: ['one', 'two'] }), { current: null, place }), null);
  });

  it('warn when the two models of a course cannot check each other', () => {
    const connections = [cloud, fakeView({ provider: 'anthropic' })];
    const roles = { ...NO_ROLES, fast: { connectionId: cloud.id, model: 'anthropic/claude-sonnet-5.6' } };
    const hint = (role: Role, model: string) => courseHint(role, { model, place: 'cloud', roles, connections });
    assert.deepEqual(hint('advanced', 'claude-sonnet-5-6'), { kind: 'same-model' });
    assert.deepEqual(hint('advanced', 'claude-opus-5-6'), { kind: 'same-family', family: 'Claude' });
    assert.equal(hint('advanced', 'gpt-6.2-sol'), null);
    assert.equal(hint('tutor', 'claude-sonnet-5-6'), null);
  });
});

const named = (model: string, name: string | null) => modelName({ ref: { model }, place: 'cloud', info: { name } });

describe('a name', () => {
  it('is the host of a typed address, and the port on this computer', () => {
    assert.equal(connectionName(fakeView({ provider: 'custom', baseUrl: 'https://ai.example.org/v1' })), 'ai.example.org');
    assert.equal(connectionName(fakeView({ provider: 'custom', baseUrl: 'http://localhost:9000/v1' })), 'localhost:9000');
  });

  it('is ours, else the one of the provider, else the id', () => {
    assert.equal(named('claude-sonnet-5-6', 'x'), 'Claude Sonnet 5.6');
    assert.equal(named('anthropic/claude-haiku-5.5', 'Anthropic: Claude Haiku 5.5'), 'Claude Haiku 5.5');
    assert.equal(named('qwen3.8:27b', null), 'qwen3.8:27b');
  });
});
