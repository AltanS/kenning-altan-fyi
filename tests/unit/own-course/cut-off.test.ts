/**
 * What a run does with an answer that was cut. Thinking counts against the same room as the answer, and some models
 * think for longer than they write. A finished text is never thrown away because a check of it was cut.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { askWayOf, maxTokensOf } from '#app/lib/own-course/maker-port';
import { createRun, forgetFailedParts, MakerStop, type PartProgress, type RunPorts } from '#app/lib/own-course/run';
import { CUT, fakePorts, HAPPY, NOTHING_SAID, NOTHING_WRONG, newState, PART, PLAN, solutions, type Script } from './fixtures';

const stoppedWith = (problem: string) => (cause: Error) => cause instanceof MakerStop && cause.problem === problem;

type Efforts = Parameters<typeof askWayOf>[1]['caps']['effort'];

/** The fake models say nothing about their thinking. Most real ones do. */
function withEfforts(ports: RunPorts, effort: Efforts): void {
  const { about } = ports;
  ports.about = async (ref) => {
    const facts = await about(ref);
    if (facts === null || facts.info === null) return facts;
    return { ...facts, info: { ...facts.info, caps: { ...facts.info.caps, effort } } };
  };
}

/** Of ten exercises, the reader answers the first `wrong` ones otherwise than the key. */
const doubted = (wrong: number) => solutions((id) => (Number(id.slice(2)) <= wrong ? ['gidiyor'] : ['oturuyor']));

const caps = (effort: Efforts, maxOutputTokens: number | null = null) => ({ effort, maxOutputTokens });

async function madeWith(script: Script) {
  const state = newState();
  let last: PartProgress | undefined;
  const { ports, asked } = fakePorts({ ...HAPPY, ...script }, { onPart: (_index, progress) => void (last = progress) });
  const course = await createRun(state, ports).make();
  return { state, course, asked, progress: last };
}

describe('the next try after a cut', () => {
  const waysOf = (effort: Efforts) => [0, 1, 2, 3].map((cuts) => askWayOf('rule', { cls: 'middle', caps: caps(effort), cuts }).thinking);

  it('thinks less where the model takes less', () => {
    assert.deepEqual(waysOf(['minimal', 'low', 'medium', 'high']), ['medium', 'low', 'off', 'off']);
    // It knows nothing between "none" and "high", so "low" would think as long as before.
    assert.deepEqual(waysOf(['none', 'high']), ['medium', 'off', 'off', 'off']);
  });

  it('does not say it thinks less where nobody can tell the model', () => {
    assert.deepEqual(waysOf([]), ['medium', 'medium', 'medium', 'medium']);
  });

  it('has twice the room, and never more than the model writes', () => {
    const usual = maxTokensOf('rule', 'middle');
    const roomOf = (cuts: number, most: number | null) => askWayOf('rule', { cls: 'middle', caps: caps([], most), cuts }).maxTokens;
    assert.deepEqual([0, 1, 2, 7].map((cuts) => roomOf(cuts, null)), [usual, 2 * usual, 2 * usual, 2 * usual]);
    assert.equal(roomOf(2, usual + 1), usual + 1);
  });
});

describe('an answer that was cut', () => {
  it('is asked for once more in another way, and both are counted', async () => {
    const state = newState();
    const { ports, port, asked } = fakePorts({ ...HAPPY, 'solve:1.1.1': [CUT, HAPPY['solve:1.1.1']] });
    withEfforts(ports, ['low', 'medium', 'high']);

    const course = await createRun(state, ports).make();

    const tries = port.asked.filter(({ request }) => request.purpose === 'solve:1.1.1').map(({ request }) => [request.thinking, request.maxTokens]);
    const room = maxTokensOf('solve', 'middle');
    assert.deepEqual(tries, [['medium', room], ['low', 2 * room]]);
    assert.deepEqual([asked.length, course.checked.solvedBlind, course.checked.unfinished], [6, 10, []]);
    const usual = newState();
    await createRun(usual, fakePorts(HAPPY).ports).make();
    assert.ok(state.spentUsd > usual.spentUsd);
  });

  it('changes how that model is asked for the rest of the run, and only for that kind of question', async () => {
    const { ports, port } = fakePorts({
      ...HAPPY,
      'solve:1.1.1': [CUT, doubted(1)],
      'rule:1.1.1': { rulings: [{ id: '1.01', ruling: 'replace', because: 'unclear', item: PART.items[0] }] },
      'solve:1.1.2': { solved: [{ id: '1.01', answers: ['oturuyor'], remark: null }] },
    });

    await createRun(newState(), ports).make();

    const roomOf = (purpose: string) => port.asked.findLast(({ request }) => request.purpose === purpose)?.request.maxTokens;
    assert.equal(roomOf('solve:1.1.2'), 2 * maxTokensOf('solve', 'middle'));
    assert.equal(roomOf('wrong:1.1'), maxTokensOf('wrong', 'middle'));
    assert.equal(roomOf('rule:1.1.1'), maxTokensOf('rule', 'capable'));
  });

  it('is taken when it was whole and only blanks came after it', async () => {
    const { ports, asked } = fakePorts({ ...HAPPY, 'solve:1.1.1': { text: `${JSON.stringify(HAPPY['solve:1.1.1'])}\n\n\n  `, finish: 'length' } });

    const course = await createRun(newState(), ports).make();

    assert.equal(course.checked.solvedBlind, 10);
    assert.equal(asked.filter((step) => step === 'solve:1.1.1').length, 1);
  });

  it('thinks as before in more room when the provider refuses to have it think less', async () => {
    // OpenRouter lists "none" for Mistral Large 4, and Mistral does not take it (2026-12-27).
    const state = newState();
    const { ports, port } = fakePorts({ ...HAPPY, plan: [CUT, { problem: 'failed' }, PLAN], 'part:1.1': [CUT, PART] });
    withEfforts(ports, ['none', 'high']);

    await createRun(state, ports).make();

    const thoughtFor = (purpose: string) => port.asked.filter(({ request }) => request.purpose === purpose).map(({ request }) => [request.thinking, request.maxTokens]);
    const [planRoom, partRoom] = [maxTokensOf('plan', 'capable'), maxTokensOf('part', 'capable')];
    assert.deepEqual(thoughtFor('plan'), [['medium', planRoom], ['off', 2 * planRoom], ['medium', 2 * planRoom]]);
    assert.deepEqual(thoughtFor('part:1.1'), [['medium', partRoom], ['medium', 2 * partRoom]]);
  });

  it('stops the run when it is the text itself, and going on asks in a further way', async () => {
    const state = newState();
    const first = fakePorts({ ...HAPPY, 'part:1.1': CUT });
    withEfforts(first.ports, ['none', 'low', 'medium']);

    await assert.rejects(createRun(state, first.ports).make(), stoppedWith('cut-off'));

    assert.deepEqual(first.asked, ['plan', 'part:1.1', 'part:1.1']);
    const second = fakePorts(HAPPY);
    withEfforts(second.ports, ['none', 'low', 'medium']);
    await createRun(state, second.ports).make();
    const [again] = second.port.asked;
    assert.deepEqual([again?.request.purpose, again?.request.thinking, again?.request.maxTokens], ['part:1.1', 'off', 2 * maxTokensOf('part', 'capable')]);
  });
});

describe('a check that cannot be finished', () => {
  it('leaves the part as it was written, and the course says that nobody looked', async () => {
    const { course, asked, progress } = await madeWith({ 'solve:1.1.1': CUT });

    assert.equal(asked.filter((step) => step === 'solve:1.1.1').length, 2);
    assert.equal(course.parts[0]?.items.length, 10);
    assert.deepEqual(course.checked, { solvedBlind: 0, changed: 0, dropped: 0, checks: ['code', 'wrong-answers', 'read'], keptAgainst: 0, unfinished: ['p1'] });
    assert.deepEqual([progress?.step, progress?.isUnfinished], ['done', true]);
  });

  it('says that no second model read it when no answer of that model came', async () => {
    const { course } = await madeWith({ 'solve:1.1.1': CUT, 'wrong:1.1': CUT, 'read:1.1': CUT });

    assert.deepEqual([course.madeBy.fast, course.checked.checks], [null, ['code']]);
  });

  it('leaves out what the reader doubted while enough is left, and then the part is checked', async () => {
    const { course, progress } = await madeWith({ 'solve:1.1.1': doubted(2), 'rule:1.1.1': CUT });

    assert.deepEqual([course.parts[0]?.items.length, course.checked.solvedBlind, course.checked.dropped], [8, 8, 2]);
    assert.deepEqual([course.checked.unfinished, progress?.isUnfinished], [[], false]);
  });

  it('keeps the part when too many were doubted, and says that the look did not finish', async () => {
    const { course, asked } = await madeWith({ 'solve:1.1.1': doubted(5), 'rule:1.1.1': CUT });

    assert.ok(!asked.includes('part:1.2'));
    assert.deepEqual([course.parts[0]?.items.length, course.checked.solvedBlind, course.checked.dropped], [8, 5, 2]);
    assert.deepEqual(course.checked.unfinished, ['p1']);
  });

  it('leaves out what was written anew and nobody solved', async () => {
    const replaced = { rulings: [{ id: '1.01', ruling: 'replace', because: 'unclear', item: PART.items[0] }] };
    const { course } = await madeWith({ 'solve:1.1.1': doubted(1), 'rule:1.1.1': replaced, 'solve:1.1.2': CUT });

    assert.deepEqual([course.checked.solvedBlind, course.checked.changed, course.checked.dropped, course.checked.unfinished], [9, 0, 1, []]);
  });

  it('is not claimed when the wrong answers were not read in every part', async () => {
    const { course } = await madeWith({ 'wrong:1.1': { problem: 'refused' } });

    assert.deepEqual([course.checked.checks, course.checked.unfinished], [['code', 'solved', 'read'], []]);
  });

  it('is not claimed when nobody read the other sentences, and the part says so', async () => {
    const { course } = await madeWith({ 'read:1.1': CUT });

    assert.deepEqual([course.checked.checks, course.checked.unfinished], [['code', 'solved', 'wrong-answers'], ['p1']]);
  });

  it('is asked for no more, also after a closed tab', async () => {
    const { state, course } = await madeWith({ 'solve:1.1.1': CUT });
    const { ports, asked } = fakePorts({});

    assert.deepEqual(await createRun(structuredClone(state), ports, { isSavedOnly: true }).ready(), course);
    assert.deepEqual(await createRun(structuredClone(state), ports).make(), course);
    assert.deepEqual(asked, []);
  });

  it('does not hide a stop of the run', async () => {
    const lost = fakePorts({ ...HAPPY, 'solve:1.1.1': { problem: 'unreachable', mayHaveRun: true } });
    await assert.rejects(createRun(newState(), lost.ports).make(), stoppedWith('unreachable'));
    const broke = fakePorts({ ...HAPPY, 'solve:1.1.1': { problem: 'no-funds' } });
    await assert.rejects(createRun(newState(), broke.ports).make(), stoppedWith('no-funds'));
  });

  it('is asked for again when the whole part is written anew', () => {
    const state = newState({ failedParts: [0], openChecks: ['solve:1.1.1', 'solve:2.1.1'] });

    forgetFailedParts(state);

    assert.deepEqual(state.openChecks, ['solve:2.1.1']);
  });
});

describe('two parts of which one was not checked to the end', () => {
  const second = { ...PLAN.parts[0], title: 'Away', goal: 'Say where you go.', teaches: '-e', leavesOut: 'the rest', scene: 'Outside.' };
  const solvedTwo = { solved: PART.items.map((_item, index) => ({ id: `2.${String(index + 1).padStart(2, '0')}`, answers: ['oturuyor'], remark: null })) };
  const TWO: Script = { ...HAPPY, plan: { ...PLAN, parts: [...PLAN.parts, second] }, 'part:2.1': PART, 'solve:2.1.1': solvedTwo, 'wrong:2.1': NOTHING_SAID, 'read:2.1': NOTHING_WRONG };

  it('names that part, counts the other one, and claims what holds for both', async () => {
    const { ports } = fakePorts({ ...TWO, 'solve:2.1.1': CUT, 'wrong:2.1': CUT, 'read:2.1': CUT });

    const { checked } = await createRun(newState(), ports).make();

    assert.deepEqual([checked.solvedBlind, checked.unfinished, checked.checks], [10, ['p2'], ['code', 'solved']]);
  });

  it('loses the mark when the part is written again and checked', async () => {
    const { ports } = fakePorts({ ...TWO, 'solve:2.1.1': CUT });
    const course = await createRun(newState(), ports).make();
    const rewrite = { course, partId: 'p2', note: null };
    const answers = { plan: JSON.stringify({ ...PLAN, parts: [...PLAN.parts, second] }) };

    const again = await createRun(newState({ rewrite, answers, startedAt: 1 }), fakePorts(TWO).ports).make();

    assert.deepEqual([course.checked.unfinished, again.checked.unfinished], [['p2'], []]);
  });
});
