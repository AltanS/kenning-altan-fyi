import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMaker, type MakerStore } from '#app/lib/own-course/worker/maker';
import type { OpenRouter } from '#app/lib/own-course/worker/openrouter';
import type { MakerEvent, RunView } from '#app/lib/own-course/worker/protocol';
import type { MakerState } from '#app/lib/own-course/run';
import { HAPPY, WISH } from './fixtures';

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

function setUp(device = memory()) {
  const events: MakerEvent[] = [];
  const asked: string[] = [];
  const answers = new Map(Object.entries(HAPPY));
  const router: OpenRouter = {
    ask: async ({ step }) => {
      asked.push(step);
      return { ok: true, usd: 0.01, text: JSON.stringify(answers.get(step)) };
    },
    keyInfo: async (key) =>
      key === 'sk-good' ? { ok: true, info: { limitUsd: 5, leftUsd: 4, endsAt: null } } : { ok: false, problem: 'key-ended' },
    exchange: async () => null,
    prices: async () => new Map(),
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
  return { maker, events, asked, run, kept: device.kept };
}

async function planned(stay = false) {
  const setup = setUp();
  await setup.maker.handle({ type: 'open', database: 'test' });
  await setup.maker.handle({ type: 'paste-key', key: 'sk-good', stay });
  await setup.maker.handle({ type: 'plan', wish: WISH, models: MODELS, limitUsd: 2 });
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

  it('forgets the run on discard', async () => {
    const { maker, run, kept } = await planned();

    await maker.handle({ type: 'discard' });

    assert.equal(run(), null);
    assert.equal(kept.run, null);
  });
});
