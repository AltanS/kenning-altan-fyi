import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  currentEntry,
  openSession,
  sessionReducer,
  type SessionAction,
  type SessionState,
} from '#app/components/practice/session/session-state';
import type { Entry } from '#app/components/practice/session/task';
import { REPLAY_MAX } from '#app/lib/tutor/plan/budget';
import { skillKey, type Feedback } from '#app/lib/tutor/types';
import { gap, unit, wordKeyOf } from './helpers';

const course = unit(1);
const recordKey = skillKey('tr', course.id);

const ruleEntry = (at: number): Entry => ({
  id: `${at}`,
  step: { kind: 'exercise', itemKey: recordKey, exerciseId: `${course.id}.${at + 1}`, why: 'new' },
  task: { kind: 'exercise', item: course.items[at] ?? gap('none'), recordKey, unit: course, word: null },
  reason: null,
  isRepeat: false,
});
const wordEntry = (lemma: string): Entry => ({
  id: lemma,
  step: { kind: 'review-word', itemKey: wordKeyOf(lemma) },
  task: {
    kind: 'recall',
    word: {
      itemKey: wordKeyOf(lemma),
      lemma,
      article: null,
      gloss: { text: 'x', lang: 'en' },
      hint: null,
      isMachineGuess: false,
      key: { lemma, gender: null, article: null, also: [], near: [] },
      context: null,
    },
  },
  reason: null,
  isRepeat: false,
});

const start = (queue: Entry[]): SessionState =>
  openSession({ queue, lines: [], cards: new Map(), hidden: new Set(), asked: new Set() });
const run = (state: SessionState, ...actions: SessionAction[]): SessionState => actions.reduce(sessionReducer, state);
const feedback: Feedback = {
  frame: 'different',
  given: 'evde',
  right: 'eve',
  diff: [],
  say: null,
  note: null,
  linkToRule: true,
};
const next = (comesBack: boolean): SessionAction => ({ type: 'advance', line: null, comesBack });

describe('the page of a session', () => {
  it('asks a missed rule again at the end, with another sentence of the same type', () => {
    const state = run(start([ruleEntry(0), ruleEntry(1)]), next(true));
    const repeat = state.queue.at(-1);
    assert.equal(state.queue.length, 3);
    assert.ok(repeat?.isRepeat && repeat.task.kind === 'exercise' && repeat.task.item.type === 'gap');
    assert.ok(![course.items[0]?.id, course.items[1]?.id].includes(repeat.task.item.id));
  });

  it('asks a missed word again as it was', () => {
    const state = run(start([wordEntry('durak')]), next(true));
    assert.deepEqual(state.queue[1]?.task, state.queue[0]?.task);
  });

  it('never repeats a repeat, and stops at the limit', () => {
    const once = run(start([wordEntry('durak')]), next(true), next(true));
    assert.equal(once.queue.length, 2);
    const many = Array.from({ length: REPLAY_MAX + 3 }, (_, index) => wordEntry(`w${index}`));
    const missed = run(start(many), ...many.map(() => next(true)));
    assert.equal(missed.queue.length, many.length + REPLAY_MAX);
  });

  it('gives one second look, and an empty field does not use it up', () => {
    const empty = run(start([ruleEntry(0)]), { type: 'nudge', reason: 'empty' });
    assert.equal(empty.isNudged, false);
    assert.equal(run(empty, { type: 'nudge', reason: 'near' }).isNudged, true);
  });

  it('starts a slip over on the same line with an empty page state', () => {
    const answered = run(
      start([ruleEntry(0)]),
      { type: 'hint' },
      { type: 'verdict', shown: { kind: 'miss', feedback, isArticleUnchecked: false, letters: null, errorTag: null, eventId: 'e' } },
    );
    const again = run(answered, { type: 'redo' });
    assert.equal(currentEntry(again)?.id, '0');
    assert.deepEqual([again.shown, again.isHinted, again.attempt], [null, false, 1]);
  });

  it('takes a word off the page with its later lines, and keeps the lines before', () => {
    const state = run(
      start([wordEntry('okul'), wordEntry('durak'), wordEntry('durak'), wordEntry('kitap')]),
      next(false),
      { type: 'leave-out', itemKey: wordKeyOf('durak') },
    );
    assert.deepEqual(
      state.queue.map((entry) => entry.id),
      ['okul', 'kitap'],
    );
    assert.equal(currentEntry(state)?.id, 'kitap');
  });

  it('never brings a hidden exercise back as a repeat', () => {
    const only = { ...course, items: course.items.slice(0, 2) };
    const entry: Entry = {
      ...ruleEntry(0),
      task: { kind: 'exercise', item: gap('g0'), recordKey, unit: only, word: null },
    };
    const [first, second] = only.items;
    const state = run(start([entry, entry]), { type: 'hide', exerciseId: first?.id ?? '' }, next(true));
    const repeat = state.queue.at(-1)?.task;
    assert.equal(repeat?.kind === 'exercise' ? repeat.item.id : null, second?.id);
  });
});
