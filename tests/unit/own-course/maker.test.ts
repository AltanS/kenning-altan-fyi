import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { NO_USAGE, type AskResult } from '#app/lib/ai/model/port';
import { LISTED_PRICES, suggestedCourseUsd } from '#app/lib/own-course/listed-prices';
import { LIMITS_USD, SHORT_LIST } from '#app/lib/own-course/model-choice';
import type { MakerModels, MakerState } from '#app/lib/own-course/run';
import { createMaker, type MakerStore } from '#app/lib/own-course/worker/maker';
import { LIMIT_MAX_USD, type RunView } from '#app/lib/own-course/worker/protocol';
import { FAKE_MODELS } from '../../support/fake-model-port';
import { DEVICE_ONLY, HAPPY, makerPortOver, MODELS, PART, PLAN, scripted, solutions, WISH, type Script } from './fixtures';

interface Kept {
  run: MakerState | null;
}

function memory() {
  const kept: Kept = { run: null };
  const store: MakerStore = {
    readRun: async () => structuredClone(kept.run),
    writeRun: async (run) => void (kept.run = structuredClone(run)),
  };
  return { kept, store };
}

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
  'read:2.1': { wrong: [] },
  'read:2.2': { wrong: [] },
};

function thinSolutions() {
  return { solved: [1, 2, 3].map((place) => ({ id: `2.0${place}`, answers: ['oturuyor'], remark: null })) };
}

type Lock = (work: () => Promise<void>) => Promise<void>;

/** One Web Lock over two tabs. */
function sharedLock(): Lock {
  let last: Promise<void> = Promise.resolve();
  return (work) => {
    last = last.then(work);
    return last;
  };
}

interface SetUp {
  device?: ReturnType<typeof memory>;
  script?: Script;
  lock?: Lock;
}

function setUp({ device = memory(), script = HAPPY, lock = (work) => work() }: SetUp = {}) {
  const runs: (RunView | null)[] = [];
  const { port, asked } = scripted(script);
  const models = makerPortOver(port);
  const maker = createMaker({
    models,
    store: () => device.store,
    emit: ({ run }) => runs.push(run),
    wait: async () => undefined,
    now: () => Date.UTC(2026, 11, 26),
    random: () => 0.5,
    lock,
  });
  return { maker, runs, asked, port, models, run: () => runs.at(-1) ?? null, kept: device.kept, device };
}

interface Planned {
  script?: Script;
  limitUsd?: number;
  models?: MakerModels;
}

async function planned({ script = HAPPY, limitUsd = 2, models = MODELS }: Planned = {}) {
  const setup = setUp({ script });
  await setup.maker.handle({ type: 'open', database: 'test' });
  await setup.maker.handle({ type: 'plan', wish: WISH, models, limitUsd, size: 'course' });
  return setup;
}

describe('the maker', () => {
  it('shows the plan first and writes only after go', async () => {
    const { maker, asked, run } = await planned();
    assert.equal(run()?.status, 'planned');
    assert.deepEqual(asked, ['plan']);
    assert.ok((run()?.restUsd ?? 0) > 0);

    await maker.handle({ type: 'go' });

    assert.equal(run()?.status, 'done');
    assert.equal(run()?.course?.title, 'Where something is');
  });

  it('says that it has no run before it asks about any model', async () => {
    const { maker, runs, asked } = setUp();

    await maker.handle({ type: 'open', database: 'test' });

    assert.deepEqual([runs, asked], [[null], []]);
  });

  it('finds the run again after the tab closed, with its prices', async () => {
    const first = await planned();
    const second = setUp({ device: first.device });

    await second.maker.handle({ type: 'open', database: 'test' });

    assert.equal(second.run()?.status, 'planned');
    assert.equal(second.run()?.restUsd, first.run()?.restUsd);
    assert.deepEqual(second.asked, []);
  });

  it('goes on past its limit with a higher one and another model, and keeps what is saved', async () => {
    const { maker, asked, port, run } = await planned({ limitUsd: 0.3 });
    await maker.handle({ type: 'go' });
    assert.equal(run()?.problem, 'limit');
    assert.ok((run()?.allowUsd ?? 0) > 0);

    await maker.handle({ type: 'go', limitUsd: 2, models: { advanced: FAKE_MODELS.middle.ref, fast: FAKE_MODELS.middle.ref } });

    assert.deepEqual(asked, ['plan', 'part:1.1', 'solve:1.1.1', 'wrong:1.1', 'read:1.1']);
    assert.deepEqual(port.asked.map(({ cls }) => cls), ['capable', 'middle', 'middle', 'middle', 'middle']);
    assert.equal(run()?.course?.madeBy.advanced.model, 'claude-sonnet-5-6, google/gemini-3.8-flash');
  });

  it('finishes with the parts that are ready, and pays nothing for it', async () => {
    const { maker, asked, run } = await planned({ script: TWO_PARTS });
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
    const first = await planned({ script: TWO_PARTS });
    await first.maker.handle({ type: 'go' });
    const second = setUp({ device: first.device, script: TWO_PARTS });

    await second.maker.handle({ type: 'open', database: 'test' });

    assert.deepEqual(second.run()?.parts, first.run()?.parts);
    assert.deepEqual(second.asked, []);
  });

  it('writes one part of a saved course again, with new exercise ids and one version up', async () => {
    const first = await planned();
    await first.maker.handle({ type: 'go' });
    const course = first.run()?.course;
    assert.ok(course);
    const second = setUp({ script: { 'part:1.1': PART, 'solve:1.1.1': solutions(() => ['oturuyor']), 'wrong:1.1': { said: [] }, 'read:1.1': { wrong: [] } } });
    await second.maker.handle({ type: 'open', database: 'test' });

    await second.maker.handle({ type: 'rewrite', course, partId: 'p1', note: 'too easy', models: MODELS, limitUsd: 1 });

    const again = second.run()?.course;
    assert.equal(again?.id, course.id);
    assert.equal(again?.version, 2);
    const before = new Set(course.parts[0]?.items.map((item) => item.id));
    assert.ok(again?.parts[0]?.items.every((item) => !before.has(item.id)));
    assert.deepEqual(second.asked, ['part:1.1', 'solve:1.1.1', 'wrong:1.1', 'read:1.1']);
    assert.doesNotMatch(JSON.stringify(again), /too easy/u);
  });

  it('refuses a wish that is too long and a limit that is too high, whatever a screen sends', async () => {
    const { maker, asked } = await planned();

    await assert.rejects(maker.handle({ type: 'plan', wish: { ...WISH, request: 'x'.repeat(301) }, models: MODELS, limitUsd: 2, size: 'course' }));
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

describe('two tabs', () => {
  it('ask their models one after the other, and never at the same time', async () => {
    const lock = sharedLock();
    const tabs = [setUp({ lock }), setUp({ lock })];
    let running = 0;
    let most = 0;
    for (const { models, maker } of tabs) {
      const { ask } = models;
      models.ask = async (ref, request) => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, 2));
        running -= 1;
        return ask(ref, request);
      };
      await maker.handle({ type: 'open', database: 'test' });
    }

    await Promise.all(tabs.map(({ maker }) => maker.handle({ type: 'plan', wish: WISH, models: MODELS, limitUsd: 2, size: 'course' })));

    assert.equal(most, 1);
    assert.deepEqual(tabs.map(({ asked }) => asked), [['plan'], ['plan']]);
  });
});

describe('what the maker says about a stop', () => {
  it('names the model that did not answer, and whether the question may have been paid', async () => {
    const { maker, run } = await planned({ script: { ...HAPPY, 'solve:1.1.1': { problem: 'unreachable', mayHaveRun: true } } });

    await maker.handle({ type: 'go' });

    assert.equal(run()?.status, 'stopped');
    assert.deepEqual([run()?.problem, run()?.problemAt, run()?.isLost], ['unreachable', MODELS.fast, true]);
  });

  it('says that a run costs nothing', async () => {
    const { run } = await planned({ models: DEVICE_ONLY });

    assert.deepEqual([run()?.isFree, run()?.spentUsd, run()?.restUsd], [true, 0, 0]);
  });
});

describe('"Stop"', () => {
  /** The part is asked for and never answered, until the question is stopped. */
  async function stoppedInside(models: MakerModels) {
    const setup = await planned({ models });
    const { ask } = setup.models;
    let signal: AbortSignal | undefined;
    const answers: ((result: AskResult) => void)[] = [];
    const paid = new Promise<AskResult>((resolve) => void answers.push(resolve));
    const answer = (result: AskResult): void => {
      for (const resolve of answers) resolve(result);
    };
    const isAsked = new Promise<void>((resolve) => {
      setup.models.ask = (ref, request) => {
        if (!request.purpose.startsWith('part:')) return ask(ref, request);
        signal = request.signal;
        resolve();
        signal?.addEventListener('abort', () => answer({ ok: false, problem: 'stopped', usage: NO_USAGE, retryAfterMs: null, mayHaveRun: false }));
        return paid;
      };
    });
    const going = setup.maker.handle({ type: 'go' });
    await isAsked;
    await setup.maker.handle({ type: 'stop' });
    return { ...setup, going, isCut: signal?.aborted, answer };
  }

  it('ends a call that costs nothing', async () => {
    const { going, isCut, run } = await stoppedInside(DEVICE_ONLY);
    await going;

    assert.equal(isCut, true);
    assert.deepEqual([run()?.status, run()?.problem], ['stopped', 'stopped']);
  });

  it('lets a paid call end, and keeps its answer', async () => {
    const { going, isCut, answer, kept } = await stoppedInside(MODELS);
    assert.equal(isCut, false);

    answer({
      ok: true,
      text: JSON.stringify(PART),
      finish: 'stop',
      usage: { inputTokens: 1, outputTokens: 1, usd: 0.1, usdFrom: 'provider' },
      schemaLevel: 'strict',
      model: 'm',
      ms: { first: 1, total: 1 },
    });
    await going;

    assert.ok(kept.run?.answers['part:1.1'] !== undefined);
  });
});

describe('the price of a course before a model is connected', () => {
  it('is known for every model of the short list', () => {
    for (const { id } of [...SHORT_LIST.advanced, ...SHORT_LIST.fast]) assert.ok(LISTED_PRICES.has(id), id);
    assert.ok((suggestedCourseUsd() ?? 0) > 0.1);
  });

  it('comes with no limit that the worker refuses', () => {
    assert.ok(Math.max(...LIMITS_USD) <= LIMIT_MAX_USD);
  });
});
