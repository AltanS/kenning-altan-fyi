/** What the screen remembers of a talk with a model, and what a reload finds again. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  draftAfter,
  firstState,
  splitDraft,
  talkReducer,
  type TalkAction,
  type TalkState,
} from '#app/components/practice/talk/talk-state';
import type { TalkLine } from '#app/lib/ai/contracts';
import type { AiProblem } from '#app/lib/ai/model/port';

const run = (actions: TalkAction[], from: TalkState = firstState([])) => actions.reduce(talkReducer, from);

const ready: TalkAction = { type: 'prepared', result: 'ready', opening: 'Hallo!', used: [] };
const talking = run([{ type: 'prepare' }, ready]);

const says = (line: string): TalkAction[] => [{ type: 'write', line }, { type: 'send' }];
const answer = (line: string, ended = false): TalkAction => ({
  type: 'replied',
  reply: { state: 'ok', turn: { line, aside: null, ended } },
  used: ['greet'],
});
const fails = (problem: AiProblem): TalkAction => ({ type: 'replied', reply: { state: 'problem', problem }, used: [] });

const texts = (state: TalkState) => state.entries.map((entry) => (entry.kind === 'aside' ? entry.aside : entry.text));

describe('a talk with a model', () => {
  it('opens with the line of the partner', () => {
    assert.equal(talking.phase, 'talking');
    assert.deepEqual(texts(talking), ['Hallo!']);
  });

  it('counts an answered line as a turn, empties the field and keeps the used goals', () => {
    const state = run([...says(' Guten Tag '), answer('Bitte?')], talking);
    assert.deepEqual(texts(state), ['Hallo!', 'Guten Tag', 'Bitte?']);
    assert.deepEqual([state.turns, state.isWaiting, state.line], [1, false, '']);
    assert.deepEqual(state.used, ['greet']);
  });

  it('shows an aside and does not count it', () => {
    const aside: TalkAction = {
      type: 'replied',
      reply: { state: 'ok', turn: { line: null, aside: 'off-scene', ended: false } },
      used: [],
    };
    const state = run([...says('Fussball?'), aside], talking);
    assert.deepEqual(texts(state), ['Hallo!', 'Fussball?', 'off-scene']);
    assert.equal(state.turns, 0);
  });

  it('keeps every line after a stopped model and sends the same one again', () => {
    const stopped = run([...says('Brot'), fails('device-failed')], talking);
    assert.deepEqual([stopped.problem, stopped.pending], ['device-failed', 'Brot']);
    const again = run([{ type: 'retry' }, answer('Gern.')], stopped);
    assert.deepEqual(texts(again), ['Hallo!', 'Brot', 'Gern.']);
    assert.deepEqual([again.problem, again.pending], [null, null]);
  });

  it('gives a line back that the model did not want to answer, because the same words would fail again', () => {
    const refused = run([...says('Brot'), fails('refused')], talking);
    assert.deepEqual(texts(refused), ['Hallo!']);
    assert.deepEqual([refused.line, refused.pending, refused.problem], ['Brot', null, 'refused']);
    assert.equal(run([...says('Ein Brot, bitte')], refused).problem, null);
  });

  it('sends nothing empty, nothing while it waits, and nothing beside a line without an answer', () => {
    assert.deepEqual(texts(run(says('  '), talking)), ['Hallo!']);
    const waiting = run(says('Eins'), talking);
    assert.deepEqual(texts(run(says('Zwei'), waiting)), ['Hallo!', 'Eins']);
    const stopped = run([fails('stopped')], waiting);
    assert.deepEqual(texts(run(says('Zwei'), stopped)), ['Hallo!', 'Eins']);
  });

  it('ends on the goodbye or the button, and an answer that comes late changes nothing', () => {
    assert.equal(run([...says('Tschüss'), answer('Tschüss!', true)], talking).phase, 'ended');
    const finished = run([...says('Brot'), { type: 'finish' }], talking);
    assert.equal(finished.phase, 'ended');
    assert.equal(run([answer('zu spät')], finished), finished);
  });

  it('lets a model that did not start be started again', () => {
    const failed = run([{ type: 'prepare' }, { ...ready, result: 'other-tab' }]);
    assert.deepEqual([failed.phase, failed.problem], ['preparing', 'other-tab']);
    assert.equal(run([{ type: 'prepare' }, ready], failed).phase, 'talking');
  });
});

describe('a talk after a reload', () => {
  const lines: TalkLine[] = [
    { who: 'partner', text: 'Hallo!' },
    { who: 'learner', text: 'Guten Tag' },
    { who: 'partner', text: 'Bitte?' },
  ];

  it('shows its lines at once, counts them, and asks for no new opening', () => {
    const state = run([{ type: 'prepare' }, ready], firstState(lines));
    assert.deepEqual(texts(state), ['Hallo!', 'Guten Tag', 'Bitte?']);
    assert.deepEqual([state.phase, state.turns, state.problem], ['talking', 1, null]);
  });

  it('sends a line that had no answer yet only after a tap', () => {
    const cut: TalkLine[] = [...lines, { who: 'learner', text: 'Ein Brot' }];
    assert.deepEqual(splitDraft(cut), { answered: lines, pending: 'Ein Brot' });
    const state = run([{ type: 'prepare' }, ready], firstState(cut));
    assert.deepEqual([state.problem, state.pending, state.turns, state.isWaiting], ['stopped', 'Ein Brot', 1, false]);
    assert.deepEqual(texts(run([{ type: 'retry' }, answer('Gern.')], state)).slice(-2), ['Ein Brot', 'Gern.']);
  });

  it('finds the lines as they stood after each answer, and nothing once the talk is over', () => {
    const turn = { line: 'Bitte?', aside: null, ended: false };
    assert.equal(draftAfter({ state: 'ok', turn }, lines), lines);
    assert.equal(draftAfter({ state: 'ok', turn: { ...turn, ended: true } }, lines), null);
    assert.equal(draftAfter({ state: 'problem', problem: 'offline' }, lines), 'as-it-is');
    // The refused line went back into the field, so the draft must not hold it any more.
    assert.equal(draftAfter({ state: 'problem', problem: 'refused' }, lines), lines);
    assert.equal(draftAfter({ state: 'problem', problem: 'refused' }, lines.slice(0, 1)), null);
  });
});
