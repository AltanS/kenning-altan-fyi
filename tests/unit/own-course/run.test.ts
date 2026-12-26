import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ownCourseSchema } from '#app/lib/own-course/format';
import { createRun, forgetFailedParts, MakerStop, type Answer } from '#app/lib/own-course/run';
import { fakePorts, HAPPY, newState, PART, PLAN, solutions } from './fixtures';

const stoppedWith = (problem: string) => (cause: Error) => cause instanceof MakerStop && cause.problem === problem;

const CHECKS = ['code', 'solved', 'wrong-answers'];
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

    assert.deepEqual(asked, ['plan', 'part:1.1', 'solve:1.1.1', 'wrong:1.1']);
    assert.equal(ownCourseSchema.parse(course).parts[0]?.items.length, 10);
    assert.deepEqual(course.checked, { solvedBlind: 10, changed: 0, dropped: 0, checks: CHECKS, keptAgainst: 0 });
    assert.ok(Math.abs(state.spentUsd - 0.04) < 1e-9);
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

    assert.deepEqual(second.asked, ['solve:1.1.1', 'wrong:1.1']);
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
    assert.deepEqual(course.checked, { solvedBlind: 9, changed: 0, dropped: 1, checks: CHECKS, keptAgainst: 0 });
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
      'wrong:1.1': { said: [{ id: '1.01', answer: 'oturuyorum', differs: 'the same' }] },
      'rule:1.1.1': { rulings: [{ id: '1.01', ruling: 'drop', because: 'two answers', item: null }] },
    });
    const { ask } = ports;
    ports.ask = async (input) => {
      if (input.step === 'rule:1.1.1') told = input.prompt.user;
      return ask(input);
    };

    await createRun(newState(), ports).make();

    assert.ok(asked.includes('wrong:1.1'));
    assert.match(told, /people do say \\"oturuyorum/u);
  });

  it('writes a part with too few exercises once more, then says that it failed', async () => {
    const thin = { ...PART, items: PART.items.slice(0, 5) };
    const five = solutions(() => ['oturuyor'], 5);
    const nothing = { said: [] };
    const script = { plan: PLAN, 'part:1.1': thin, 'solve:1.1.1': five, 'wrong:1.1': nothing, 'part:1.2': thin, 'solve:1.2.1': five, 'wrong:1.2': nothing };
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
    let calls = 0;
    const { ports } = fakePorts(HAPPY, {
      ask: async (): Promise<Answer> => {
        calls += 1;
        return { ok: true, usd: 0.1, text: '{"title": "cut' };
      },
    });

    await assert.rejects(createRun(state, ports).plan(), stoppedWith('unreadable'));
    assert.equal(calls, 2);
    assert.ok(Math.abs(state.spentUsd - 0.2) < 1e-9);
  });

  it('does not ask again when the key has ended', async () => {
    let calls = 0;
    const { ports } = fakePorts(HAPPY, {
      ask: async (): Promise<Answer> => {
        calls += 1;
        return { ok: false, usd: 0, problem: 'key-ended', retryAfterMs: null };
      },
    });

    await assert.rejects(createRun(newState(), ports).plan(), stoppedWith('key-ended'));
    assert.equal(calls, 1);
  });
});
