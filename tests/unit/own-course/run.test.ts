import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ownCourseSchema } from '#app/lib/own-course/format';
import { NO_USAGE, type AskResult } from '#app/lib/ai/model/port';
import { maxTokensOf } from '#app/lib/own-course/maker-port';
import { createRun, forgetFailedParts, makerStateSchema, MakerStop } from '#app/lib/own-course/run';
import { FAKE_MODELS } from '../../support/fake-model-port';
import { DEVICE_ONLY, DEVICE_READS, fakePorts, HAPPY, MODELS, newState, NOTHING_WRONG, PART, PLAN, solutions, type Script } from './fixtures';

const stoppedWith = (problem: string) => (cause: Error) => cause instanceof MakerStop && cause.problem === problem;

const CHECKS = ['code', 'solved', 'wrong-answers', 'read'];
/** The first exercise as one to translate, which a second doubt does not drop by itself. */
const translation = {
  type: 'translate' as const,
  answers: ['Ali oturuyor.'],
  before: null,
  other: [],
  situation: null,
  meaning: 'Ali lives here.',
  wrong: [{ answer: 'Ali oturuyorum.', mistake: 'person' }],
  why: null,
};
const onlyFirst = (answers: string[]) => ({ solved: [{ id: '1.01', answers, remark: null }] });

describe('the run of a course', () => {
  it('ends with a course that the schema of the file reads, and counts the money', async () => {
    const state = newState();
    const { ports, asked } = fakePorts(HAPPY);

    const course = await createRun(state, ports).make();

    assert.deepEqual(asked, ['plan', 'part:1.1', 'solve:1.1.1', 'wrong:1.1', 'read:1.1']);
    assert.equal(ownCourseSchema.parse(course).parts[0]?.items.length, 10);
    assert.deepEqual(course.checked, { solvedBlind: 10, changed: 0, dropped: 0, checks: CHECKS, keptAgainst: 0, unfinished: [] });
    assert.ok(state.spentUsd > 0 && state.spentUsd < 0.1);
    assert.deepEqual(course.madeBy.advanced, { via: 'anthropic', model: 'claude-sonnet-5-6' });
    assert.deepEqual(course.madeBy.fast, { via: 'openrouter', model: 'google/gemini-3.8-flash' });
  });

  it('goes on from a saved state and pays nothing twice', async () => {
    const first = fakePorts(
      { plan: PLAN, 'part:1.1': PART },
      {},
    );
    await assert.rejects(createRun(newState(), first.ports).make(), /no answer for solve/u);
    const kept = first.saved.at(-1);
    assert.ok(kept);

    const second = fakePorts(HAPPY);
    await createRun(kept, second.ports).make();

    assert.deepEqual(second.asked, ['solve:1.1.1', 'wrong:1.1', 'read:1.1']);
  });

  it('doubts an exercise when any answer of the solver is a named wrong one', async () => {
    const { ports, asked } = fakePorts({
      ...HAPPY,
      'solve:1.1.1': solutions((id) => (id === '1.01' ? ['oturuyor', 'oturuyorum'] : ['oturuyor'])),
      'rule:1.1.1': { rulings: [{ id: '1.01', ruling: 'drop', because: 'two answers', item: null }] },
    });

    const course = await createRun(newState(), ports).make();

    assert.ok(asked.includes('rule:1.1.1'));
    assert.equal(course.checked.dropped, 1);
    assert.equal(course.parts[0]?.items.length, 9);
  });

  it('leaves out a mistake that says nothing and that no exercise names', async () => {
    const [person] = PART.mistakes;
    const unnamed = { id: 'word-order', say: 'The verb stands at the end.' };
    const { ports } = fakePorts({ ...HAPPY, 'part:1.1': { ...PART, mistakes: [person, unnamed, { id: 'x', say: 'x' }] } });

    const course = await createRun(newState(), ports).make();

    assert.deepEqual(course.parts[0]?.mistakes, [person, unnamed]);
  });

  it('solves what the last round wrote anew, and leaves it out when it is not solved', async () => {
    const written = { ...PART, items: [translation, ...PART.items.slice(1)] };
    const replaced = (round: string) => ({ rulings: [{ id: '1.01', ruling: 'replace', because: round, item: translation }] });
    const { ports, asked } = fakePorts({
      ...HAPPY,
      'part:1.1': written,
      'solve:1.1.1': solutions((id) => (id === '1.01' ? ['Ali gidiyor.'] : ['oturuyor'])),
      'rule:1.1.1': replaced('first'),
      'solve:1.1.2': onlyFirst(['Ali gidiyor.']),
      'rule:1.1.2': replaced('second'),
      'solve:1.1.3': onlyFirst(['Ali kalıyor.']),
    });

    const course = await createRun(newState(), ports).make();

    assert.equal(asked.at(-1), 'solve:1.1.3');
    assert.equal(course.parts[0]?.items.length, 9);
    assert.deepEqual(course.checked, { solvedBlind: 9, changed: 0, dropped: 1, checks: CHECKS, keptAgainst: 0, unfinished: [] });
  });

  it('drops a gap that is contested twice, without a second ruling', async () => {
    const { ports, asked } = fakePorts({
      ...HAPPY,
      'solve:1.1.1': solutions((id) => (id === '1.01' ? ['gidiyor'] : ['oturuyor'])),
      'rule:1.1.1': { rulings: [{ id: '1.01', ruling: 'replace', because: 'unclear', item: PART.items[0] }] },
      'solve:1.1.2': onlyFirst(['gidiyor']),
    });

    const course = await createRun(newState(), ports).make();

    assert.equal(asked.at(-1), 'solve:1.1.2');
    assert.equal(course.checked.dropped, 1);
  });

  it('doubts a gap when a later answer of the solver would count as a miss', async () => {
    const { ports, asked } = fakePorts({
      ...HAPPY,
      'solve:1.1.1': solutions((id) => (id === '1.01' ? ['oturuyor', 'yaşıyor'] : ['oturuyor'])),
      'rule:1.1.1': { rulings: [{ id: '1.01', ruling: 'keep', because: 'not said', item: null }] },
    });

    const course = await createRun(newState(), ports).make();

    assert.ok(asked.includes('rule:1.1.1'));
    assert.deepEqual([course.checked.keptAgainst, course.checked.solvedBlind], [1, 9]);
  });

  it('takes a named wrong answer that a third reader accepts to the writer', async () => {
    let told = '';
    const { ports, asked } = fakePorts({
      ...HAPPY,
      'wrong:1.1': { said: [{ id: '1.01', answer: 'oturuyorum', differs: 'the same', isStandard: true }] },
      'rule:1.1.1': { rulings: [{ id: '1.01', ruling: 'drop', because: 'two answers', item: null }] },
    });
    const { ask } = ports;
    ports.ask = async (ref, request) => {
      if (request.purpose === 'rule:1.1.1') told = request.messages[0]?.content ?? '';
      return ask(ref, request);
    };

    await createRun(newState(), ports).make();

    assert.ok(asked.includes('wrong:1.1'));
    assert.match(told, /people do say \\"oturuyorum/u);
  });

  it('writes a part with too few exercises once more, then says that it failed', async () => {
    const thin = { ...PART, items: PART.items.slice(0, 5) };
    const five = solutions(() => ['oturuyor'], 5);
    const nothing = { said: [] };
    const script = { plan: PLAN, 'part:1.1': thin, 'solve:1.1.1': five, 'wrong:1.1': nothing, 'read:1.1': NOTHING_WRONG, 'part:1.2': thin, 'solve:1.2.1': five, 'wrong:1.2': nothing, 'read:1.2': NOTHING_WRONG };
    const state = newState();
    const { ports, asked } = fakePorts(script);

    await assert.rejects(createRun(state, ports).make(), stoppedWith('part-failed'));
    assert.equal(asked.filter((step) => step.startsWith('part:')).length, 2);

    forgetFailedParts(state);
    assert.deepEqual(Object.keys(state.answers), ['plan']);
  });

  it('stops before a call that could pass the limit', async () => {
    const { ports, asked } = fakePorts(HAPPY);

    await assert.rejects(createRun(newState({ limitUsd: 0.01 }), ports).make(), stoppedWith('limit'));
    assert.deepEqual(asked, []);
  });

  it('starts no call after stop', async () => {
    const { ports, asked } = fakePorts(HAPPY, { isStopped: () => true });

    await assert.rejects(createRun(newState(), ports).make(), stoppedWith('stopped'));
    assert.deepEqual(asked, []);
  });

  it('tries a broken answer once more, counts both, and gives a reason', async () => {
    const state = newState();
    const billed: AskResult = {
      ok: true,
      text: '{"title": "cut',
      finish: 'stop',
      usage: { inputTokens: 10, outputTokens: 10, usd: 0.1, usdFrom: 'provider' },
      schemaLevel: 'strict',
      model: 'm',
      ms: { first: 1, total: 1 },
    };
    let calls = 0;
    const { ports } = fakePorts(HAPPY, {
      ask: async () => {
        calls += 1;
        return billed;
      },
    });

    await assert.rejects(createRun(state, ports).plan(), stoppedWith('unreadable'));
    assert.equal(calls, 2);
    assert.ok(Math.abs(state.spentUsd - 0.2) < 1e-9);
  });

  it('does not ask again when the provider refuses the key', async () => {
    const { ports, asked } = fakePorts({ plan: { problem: 'key-rejected' } });

    await assert.rejects(createRun(newState(), ports).plan(), (cause: Error) => {
      assert.ok(cause instanceof MakerStop);
      assert.deepEqual([cause.problem, cause.at, cause.isLost], ['key-rejected', MODELS.advanced, false]);
      return true;
    });
    assert.deepEqual(asked, ['plan']);
  });

  it('waits and asks once more when a provider is busy', async () => {
    const waits: number[] = [];
    let isFirst = true;
    const { ports, asked } = fakePorts(HAPPY, { wait: async (ms) => void waits.push(ms) });
    const { ask } = ports;
    ports.ask = async (ref, request) => {
      if (!isFirst) return ask(ref, request);
      isFirst = false;
      return { ok: false, problem: 'overloaded', usage: NO_USAGE, retryAfterMs: 2000, mayHaveRun: false };
    };

    await createRun(newState(), ports).plan();

    assert.deepEqual([waits, asked], [[2000], ['plan']]);
  });

  it('reads no state of the first maker', () => {
    assert.ok(makerStateSchema.safeParse(newState()).success);
    assert.ok(!makerStateSchema.safeParse({ ...newState(), version: 1, models: { advanced: 'a/writer', fast: 'b/solver' } }).success);
  });
});

/** Two parts, of which each can stop on its own. */
const TWO: Script = {
  ...HAPPY,
  plan: { ...PLAN, parts: [...PLAN.parts, { title: 'Away', goal: 'Say where you go.', teaches: '-e', leavesOut: 'the rest', scene: 'Outside.' }] },
  'part:2.1': PART,
  'solve:2.1.1': { solved: PART.items.map((_item, index) => ({ id: `2.${String(index + 1).padStart(2, '0')}`, answers: ['oturuyor'], remark: null })) },
  'wrong:2.1': { said: [] },
  'read:2.1': NOTHING_WRONG,
};

const LOST = { problem: 'unreachable', mayHaveRun: true } as const;

describe('a question that got no answer', () => {
  it('stops the run, is counted as if it had been answered, and is not asked again by itself', async () => {
    const state = newState();
    const { ports, asked, saved } = fakePorts({ ...HAPPY, 'part:1.1': LOST });

    await assert.rejects(createRun(state, ports).make(), (cause: Error) => cause instanceof MakerStop && cause.isLost && cause.problem === 'unreachable');

    assert.deepEqual(asked, ['plan', 'part:1.1']);
    // The writer costs 15 dollars for a million tokens, and a part may have 32,000 of them.
    assert.ok(state.spentUsd > 0.48);
    assert.equal(saved.at(-1)?.spentUsd, state.spentUsd);
  });

  it('starts no other question after it', async () => {
    const { ports, asked } = fakePorts({ ...TWO, 'part:1.1': LOST });

    await assert.rejects(createRun(newState(), ports).make(), (cause: Error) => cause instanceof MakerStop && cause.isLost);

    // Both parts were on their way. Neither goes on.
    assert.deepEqual(asked, ['plan', 'part:1.1', 'part:2.1']);
  });

  it('is asked again when the learner goes on, and nothing before it', async () => {
    const first = fakePorts({ ...HAPPY, 'solve:1.1.1': LOST });
    await assert.rejects(createRun(newState(), first.ports).make());
    const kept = first.saved.at(-1);
    assert.ok(kept);

    const second = fakePorts(HAPPY);
    await createRun(kept, second.ports).make();

    assert.deepEqual(second.asked, ['solve:1.1.1']);
  });
});

describe('two models at two places', () => {
  it('each get their own steps, and only the one with a price counts', async () => {
    const state = newState({ models: DEVICE_READS });
    const { ports, port } = fakePorts(HAPPY);

    const course = await createRun(state, ports).make();

    const placeOf = (purpose: string) => port.asked.find(({ request }) => request.purpose === purpose)?.ref.connectionId;
    assert.deepEqual(['plan', 'part:1.1', 'solve:1.1.1', 'wrong:1.1', 'read:1.1'].map(placeOf), ['fake-anthropic', 'fake-anthropic', 'fake-device', 'fake-device', 'fake-device']);
    assert.equal(course.madeBy.advanced.via, 'anthropic');
    assert.equal(course.madeBy.fast?.via, 'device');
    const writerOnly = newState();
    await createRun(writerOnly, fakePorts(HAPPY).ports).make();
    assert.ok(state.spentUsd > 0 && state.spentUsd < writerOnly.spentUsd);
  });

  it('go on with each its own saved answers after a tab closed between them', async () => {
    const first = fakePorts({ plan: PLAN, 'part:1.1': PART });
    await assert.rejects(createRun(newState({ models: DEVICE_READS }), first.ports).make(), /no answer for/u);
    const kept = first.saved.at(-1);
    assert.ok(kept);
    const spent = kept.spentUsd;

    const second = fakePorts(HAPPY);
    await createRun(kept, second.ports).make();

    assert.deepEqual(new Set(second.port.asked.map(({ ref }) => ref.connectionId)), new Set(['fake-device']));
    assert.equal(kept.spentUsd, spent);
  });
});

describe('a model that costs nothing', () => {
  it('writes a course for no money, also under the smallest limit', async () => {
    const state = newState({ models: DEVICE_ONLY, limitUsd: 0.01 });
    const { ports } = fakePorts(HAPPY);

    const course = await createRun(state, ports).make();

    assert.equal(state.spentUsd, 0);
    assert.deepEqual(course.madeBy.advanced, course.madeBy.fast);
  });

  it('is asked for one part at a time, and for fewer exercises', async () => {
    let running = 0;
    let most = 0;
    const { ports, port } = fakePorts(TWO);
    const { ask } = ports;
    ports.ask = async (ref, request) => {
      running += 1;
      if (request.purpose.startsWith('part:')) most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 1));
      running -= 1;
      return ask(ref, request);
    };

    await createRun(newState({ models: DEVICE_ONLY }), ports).make();

    assert.equal(most, 1);
    const writes = port.asked.find(({ request }) => request.purpose === 'part:1.1');
    assert.match(writes?.request.system ?? '', /: 11 exercises/u);
    assert.ok((writes?.request.maxTokens ?? 0) < maxTokensOf('part', 'capable'));
  });
});

describe('a model whose price nobody knows', () => {
  it('counts with a dear one, so the limit still holds', async () => {
    const { ports, asked } = fakePorts(HAPPY);
    const { about } = ports;
    ports.about = async (ref) => {
      const facts = await about(ref);
      return facts === null || facts.info === null ? facts : { ...facts, info: { ...facts.info, price: null, priceFrom: 'unknown' } };
    };

    await assert.rejects(createRun(newState({ limitUsd: 0.1 }), ports).make(), stoppedWith('limit'));
    assert.deepEqual(asked, []);
  });
});

describe('a short lesson', () => {
  it('is one part, whatever the model has planned', async () => {
    const { ports, asked } = fakePorts(TWO);

    const course = await createRun(newState({ size: 'lesson' }), ports).make();

    assert.equal(course.parts.length, 1);
    assert.ok(!asked.includes('part:2.1'));
  });
});

describe('a model that is gone', () => {
  it('stops the run with the model that is missing', async () => {
    const gone = { connectionId: 'no-such-connection', model: 'm' };
    const { ports, asked } = fakePorts(HAPPY);

    await assert.rejects(createRun(newState({ models: { ...MODELS, fast: gone } }), ports).make(), (cause: Error) => cause instanceof MakerStop && cause.problem === 'not-connected' && cause.at?.connectionId === gone.connectionId);

    assert.deepEqual(asked, ['plan', 'part:1.1']);
  });

  it('is told apart from a connection that is gone', async () => {
    const { ports } = fakePorts(HAPPY);
    const models = { ...MODELS, advanced: { ...FAKE_MODELS.capable.ref, model: 'claude-gone' } };

    await assert.rejects(createRun(newState({ models }), ports).make(), stoppedWith('model-not-found'));
  });
});
