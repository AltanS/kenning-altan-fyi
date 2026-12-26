/** What the screen remembers of a talk. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { INITIAL_TALK, talkReducer, type TalkAction, type TalkState } from '#app/components/model/talk-state';

const run = (actions: TalkAction[], from: TalkState = INITIAL_TALK) => actions.reduce(talkReducer, from);

const talking = run([{ type: 'start' }, { type: 'prepared', result: 'ready', opening: 'Hallo!' }]);

const answer = (line: string, ended = false): TalkAction => ({
  type: 'replied',
  reply: { state: 'ok', turn: { line, aside: null, ended } },
  used: ['greet'],
});

const texts = (state: TalkState) => state.entries.map((entry) => (entry.kind === 'aside' ? entry.aside : entry.text));

describe('talk', () => {
  it('opens with the line of the partner', () => {
    assert.equal(talking.phase, 'talking');
    assert.deepEqual(texts(talking), ['Hallo!']);
  });

  it('counts an answered line as a turn and keeps the used goals', () => {
    const state = run([{ type: 'send', text: ' Guten Tag ' }, answer('Bitte?')], talking);
    assert.deepEqual(texts(state), ['Hallo!', 'Guten Tag', 'Bitte?']);
    assert.equal(state.turns, 1);
    assert.equal(state.isWaiting, false);
    assert.deepEqual(state.used, ['greet']);
  });

  it('shows an aside and does not count it', () => {
    const aside: TalkAction = {
      type: 'replied',
      reply: { state: 'ok', turn: { line: null, aside: 'off-scene', ended: false } },
      used: [],
    };
    const state = run([{ type: 'send', text: 'Fussball?' }, aside], talking);
    assert.deepEqual(texts(state), ['Hallo!', 'Fussball?', 'off-scene']);
    assert.equal(state.turns, 0);
  });

  it('keeps every line after a stopped model and sends the same one again', () => {
    const stopped = run(
      [
        { type: 'send', text: 'Brot' },
        { type: 'replied', reply: { state: 'stopped' }, used: [] },
      ],
      talking,
    );
    assert.equal(stopped.problem, 'stopped');
    assert.equal(stopped.pending, 'Brot');
    const again = run([{ type: 'retry' }, answer('Gern.')], stopped);
    assert.deepEqual(texts(again), ['Hallo!', 'Brot', 'Gern.']);
    assert.equal(again.pending, null);
  });

  it('sends nothing empty and nothing while it waits', () => {
    assert.equal(run([{ type: 'send', text: '  ' }], talking), talking);
    const waiting = run([{ type: 'send', text: 'Eins' }], talking);
    assert.equal(run([{ type: 'send', text: 'Zwei' }], waiting), waiting);
  });

  it('ends on the goodbye or the button, and an answer that comes late changes nothing', () => {
    assert.equal(run([{ type: 'send', text: 'Tschüss' }, answer('Tschüss!', true)], talking).phase, 'ended');
    const finished = run([{ type: 'send', text: 'Brot' }, { type: 'finish' }], talking);
    assert.equal(finished.phase, 'ended');
    assert.equal(run([answer('zu spät')], finished), finished);
  });

  it('lets a model that did not start be started again', () => {
    const failed = run([{ type: 'start' }, { type: 'prepared', result: 'other-tab', opening: 'Hallo!' }]);
    assert.equal(failed.problem, 'other-tab');
    assert.equal(run([{ type: 'start' }], failed).problem, null);
  });
});
