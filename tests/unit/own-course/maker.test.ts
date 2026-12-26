import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { LISTED_PRICES } from '#app/lib/own-course/listed-prices';
import { DEFAULT_MODELS, LIMITS_USD, SHORT_LIST } from '#app/lib/own-course/model-choice';
import { createMaker, type MakerStore } from '#app/lib/own-course/worker/maker';
import type { OpenRouter } from '#app/lib/own-course/worker/openrouter';
import { LIMIT_MAX_USD, type MakerEvent, type RunView } from '#app/lib/own-course/worker/protocol';
import type { MakerState } from '#app/lib/own-course/run';
import { fakePorts, HAPPY, PART, PLAN, solutions, WISH } from './fixtures';

const MODELS = { advanced: 'a/writer', fast: 'b/solver' };

interface Kept {
  key: string | null;
  run: MakerState | null;
}

function memory() {
  const kept: Kept = { key: null, run: null };
  const store: MakerStore = {
    readKey: async () => kept.key,
    writeKey: async (key) => void (kept.key = key),
    readRun: async () => structuredClone(kept.run),
    writeRun: async (run) => void (kept.run = structuredClone(run)),
  };
  return { kept, store };
}

type Script = Parameters<typeof fakePorts>[0];

const PRICES = new Map([
  ['a/writer', { prompt: 2e-6, completion: 10e-6 }],
  ['b/solver', { prompt: 1e-6, completion: 4e-6 }],
  ['c/other', { prompt: 2e-6, completion: 10e-6 }],
]);

/** Two parts, of which the second never keeps enough exercises. */
const THIN = { ...PART, items: PART.items.slice(0, 3) };
const TWO_PARTS: Script = {
  ...HAPPY,
  plan: { ...PLAN, parts: [...PLAN.parts, { title: 'Away', goal: 'Say where you go.', teaches: '-e', leavesOut: 'the rest', scene: 'Outside.' }] },
  'part:2.1': THIN,
  'part:2.2': THIN,
  'solve:2.1.1': thinSolutions(),
  'solve:2.2.1': thinSolutions(),
  'wrong:2.1': { said: [] },
  'wrong:2.2': { said: [] },
};

function thinSolutions() {
  return { solved: [1, 2, 3].map((place) => ({ id: `2.0${place}`, answers: ['oturuyor'], remark: null })) };
}

function setUp(device = memory(), script: Script = HAPPY) {
  const events: MakerEvent[] = [];
  const asked: string[] = [];
  const models: string[] = [];
  const reached: string[] = [];
  const answers = new Map(Object.entries(script));
  const router: OpenRouter = {
    ask: async ({ step, model }) => {
      asked.push(step);
      models.push(model);
      return { ok: true, usd: 0.01, text: JSON.stringify(answers.get(step)) };
    },
    keyInfo: async (key) => {
      reached.push('keyInfo');
      if (key === 'sk-open') return { ok: true, info: { limitUsd: null, leftUsd: null, endsAt: null } };
      return key === 'sk-good' ? { ok: true, info: { limitUsd: 5, leftUsd: 4, endsAt: null } } : { ok: false, problem: 'key-ended' };
    },
    exchange: async () => null,
    prices: async () => {
      reached.push('prices');
      return PRICES;
    },
  };
  const maker = createMaker({
    router,
    store: () => device.store,
    emit: (event) => events.push(event),
    wait: async () => undefined,
    now: () => Date.UTC(2026, 11, 26),
    random: () => 0.5,
    lock: (work) => work(),
  });
  const run = (): RunView | null => events.findLast((event) => event.type === 'run')?.run ?? null;
  return { maker, events, asked, reached, models, run, kept: device.kept, device };
}

async function planned(stay = false, script: Script = HAPPY, limitUsd = 2) {
  const setup = setUp(memory(), script);
  await setup.maker.handle({ type: 'open', database: 'test' });
  await setup.maker.handle({ type: 'paste-key', key: 'sk-good', stay });
  await setup.maker.handle({ type: 'plan', wish: WISH, models: MODELS, limitUsd });
  return setup;
}

describe('the maker', () => {
  it('shows the plan first and writes only after go', async () => {
    const { maker, asked, run } = await planned();
    assert.equal(run()?.status, 'planned');
    assert.deepEqual(asked, ['plan']);

    await maker.handle({ type: 'go' });

    assert.equal(run()?.status, 'done');
    assert.equal(run()?.course?.title, 'Where something is');
  });

  it('never says the key to the page, and keeps it only when asked to', async () => {
    const { maker, events, kept } = await planned();
    assert.equal(kept.key, null);

    await maker.handle({ type: 'stay', stay: true });
    assert.equal(kept.key, 'sk-good');
    await maker.handle({ type: 'disconnect' });

    assert.equal(kept.key, null);
    assert.doesNotMatch(JSON.stringify(events), /sk-good/u);
    assert.doesNotMatch(JSON.stringify(kept.run), /sk-good/u);
  });

  it('refuses a key that the provider does not know', async () => {
    const { maker, events } = setUp();
    await maker.handle({ type: 'open', database: 'test' });
    await maker.handle({ type: 'paste-key', key: 'sk-bad', stay: true });

    assert.deepEqual(events.at(-1), { type: 'account', account: { connected: false }, problem: 'key-ended' });
  });

  it('finds the run again after the tab closed', async () => {
    const first = await planned(true);
    const second = setUp({ kept: first.kept, store: { ...memory().store, readKey: async () => first.kept.key, readRun: async () => first.kept.run } });

    await second.maker.handle({ type: 'open', database: 'test' });

    assert.equal(second.run()?.status, 'planned');
    assert.deepEqual(second.asked, []);
  });

  it('goes on past its limit with a higher one and another model, and keeps what is saved', async () => {
    const { maker, asked, models, run } = await planned(false, HAPPY, 0.1);
    await maker.handle({ type: 'go' });
    assert.equal(run()?.problem, 'limit');
    assert.ok((run()?.allowUsd ?? 0) > 0);

    await maker.handle({ type: 'go', limitUsd: 2, models: { advanced: 'c/other', fast: 'b/solver' } });

    assert.deepEqual(asked, ['plan', 'part:1.1', 'solve:1.1.1', 'wrong:1.1']);
    assert.deepEqual(models, ['a/writer', 'c/other', 'b/solver', 'b/solver']);
    assert.equal(run()?.course?.madeBy.advanced, 'a/writer, c/other');
  });

  it('finishes with the parts that are ready, and pays nothing for it', async () => {
    const { maker, asked, run } = await planned(false, TWO_PARTS);
    await maker.handle({ type: 'go' });
    assert.equal(run()?.problem, 'part-failed');
    assert.deepEqual(run()?.parts.map((part) => part.step), ['done', 'failed']);
    const paid = asked.length;

    await maker.handle({ type: 'finish' });

    assert.equal(run()?.status, 'done');
    assert.deepEqual(run()?.course?.parts.map((part) => part.id), ['p1']);
    assert.equal(asked.length, paid);
  });

  it('tells the progress of each part again after the tab closed', async () => {
    const first = await planned(true, TWO_PARTS);
    await first.maker.handle({ type: 'go' });
    const second = setUp(first.device, TWO_PARTS);

    await second.maker.handle({ type: 'open', database: 'test' });

    assert.deepEqual(second.run()?.parts, first.run()?.parts);
    assert.deepEqual(second.asked, []);
  });

  it('writes one part of a saved course again, with new exercise ids and one version up', async () => {
    const first = await planned();
    await first.maker.handle({ type: 'go' });
    const course = first.run()?.course;
    assert.ok(course);
    const second = setUp(memory(), { 'part:1.1': PART, 'solve:1.1.1': solutions(() => ['oturuyor']), 'wrong:1.1': { said: [] } });
    await second.maker.handle({ type: 'open', database: 'test' });
    await second.maker.handle({ type: 'paste-key', key: 'sk-good', stay: false });

    await second.maker.handle({ type: 'rewrite', course, partId: 'p1', note: 'too easy', models: MODELS, limitUsd: 1 });

    const again = second.run()?.course;
    assert.equal(again?.id, course.id);
    assert.equal(again?.version, 2);
    const before = new Set(course.parts[0]?.items.map((item) => item.id));
    assert.ok(again?.parts[0]?.items.every((item) => !before.has(item.id)));
    assert.deepEqual(second.asked, ['part:1.1', 'solve:1.1.1', 'wrong:1.1']);
    assert.doesNotMatch(JSON.stringify(again), /too easy/u);
  });

  it('asks the provider nothing before there is a key, and has a price for our own list', async () => {
    const { maker, events, reached } = setUp();
    await maker.handle({ type: 'open', database: 'test' });
    await maker.handle({ type: 'price', models: DEFAULT_MODELS });
    const listed = events.at(-1);
    await maker.handle({ type: 'refresh' });

    assert.ok(listed?.type === 'price' && listed.price !== null && listed.price.partUsd > 0.05);
    assert.deepEqual(reached, []);

    await maker.handle({ type: 'price', models: MODELS });
    await maker.handle({ type: 'paste-key', key: 'sk-good', stay: false });
    const today = events.findLast((event) => event.type === 'price');
    assert.ok(today?.price !== null, 'the page gets the price of today without asking again');
    assert.deepEqual(reached, ['keyInfo', 'prices']);
  });

  it('has a listed price for every model of the short list', () => {
    for (const { id } of [...SHORT_LIST.advanced, ...SHORT_LIST.fast]) assert.ok(LISTED_PRICES.has(id), id);
  });

  it('offers no limit that the worker refuses', () => {
    assert.ok(Math.max(...LIMITS_USD) <= LIMIT_MAX_USD);
  });

  it('names a price before there is a plan, and none for a model it does not know', async () => {
    const { maker, events } = setUp();
    await maker.handle({ type: 'open', database: 'test' });
    await maker.handle({ type: 'paste-key', key: 'sk-good', stay: false });

    await maker.handle({ type: 'price', models: MODELS });
    const known = events.at(-1);
    await maker.handle({ type: 'price', models: { advanced: 'x/unknown', fast: 'b/solver' } });
    const unknown = events.at(-1);

    assert.ok(known?.type === 'price' && known.price !== null && known.price.lowUsd < known.price.highUsd);
    assert.ok(unknown?.type === 'price' && unknown.price === null);
  });

  it('never keeps a key that has no limit, and says so', async () => {
    const { maker, events, kept } = setUp();
    await maker.handle({ type: 'open', database: 'test' });

    await maker.handle({ type: 'paste-key', key: 'sk-open', stay: true });
    assert.equal(kept.key, null);
    await maker.handle({ type: 'stay', stay: true });

    const account = events.findLast((event) => event.type === 'account')?.account;
    assert.ok(account?.connected && account.warning === 'no-limit' && !account.stayConnected);
    assert.equal(kept.key, null);
  });

  it('refuses a wish that is too long and a limit that is too high, whatever a screen sends', async () => {
    const { maker, asked } = await planned();

    await assert.rejects(maker.handle({ type: 'plan', wish: { ...WISH, request: 'x'.repeat(301) }, models: MODELS, limitUsd: 2 }));
    await assert.rejects(maker.handle({ type: 'go', limitUsd: 50 }));
    assert.deepEqual(asked, ['plan']);
  });

  it('forgets the run on discard', async () => {
    const { maker, run, kept } = await planned();

    await maker.handle({ type: 'discard' });

    assert.equal(run(), null);
    assert.equal(kept.run, null);
  });
});
