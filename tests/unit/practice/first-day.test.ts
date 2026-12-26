import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { CourseState } from '#app/components/practice/content/language-content';
import { firstWay } from '#app/components/practice/plan/first-day';
import { createLearning } from '#app/lib/page/learning';
import type { TopicWord } from '#app/lib/tutor/today/ports';
import { copy, NOW, pack, storeWith } from './helpers';

const topic = (name: string, ids: readonly string[]): TopicWord[] =>
  ids.map((id) => ({ conceptId: `${name}.${id}`, topic: name }));

const course = async () => pack();

/** The first plan of somebody who tapped "Start unit 1", over a word list in the order of its files. */
async function firstPlan() {
  const { planner } = createLearning({
    store: await storeWith({ source: 'course' }),
    buildTime: NOW,
    content: {
      lexiconPack: async () => null,
      isLexiconComing: () => false,
      course,
      planner: {
        course,
        topicWords: async () => [
          ...topic('body', ['body', 'head', 'face']),
          ...topic('first-words', ['hello', 'please', 'yes']),
        ],
        lemmaOf: async (conceptId) => conceptId,
        bankSentences: async () => [],
      },
    },
  });
  return planner.planToday(NOW);
}

const missing = (why: 'offline' | 'failed'): CourseState => ({ state: 'absent', why });

describe('the way in on the first day', () => {
  it('is unit 1 when the course is here, and stays there while the course comes', () => {
    assert.equal(firstWay({ course: { state: 'ready', pack: pack() }, hasOffer: true }), 'start');
    assert.equal(firstWay({ course: { state: 'arriving', settled: Promise.resolve() }, hasOffer: false }), 'arriving');
  });

  it('is the button for the course when it takes a tap', () => {
    assert.equal(firstWay({ course: { state: 'absent', why: 'saving', bytes: 1200 }, hasOffer: false }), 'saving');
    assert.equal(firstWay({ course: missing('failed'), hasOffer: false }), 'failed');
    assert.equal(firstWay({ course: { state: 'unreadable' }, hasOffer: false }), 'unreadable');
  });

  it("is the reader's own words where no course can come", () => {
    assert.equal(firstWay({ course: missing('offline'), hasOffer: false }), 'own');
    assert.equal(firstWay({ course: { state: 'none' }, hasOffer: false }), 'own');
  });
});

describe('the first session', () => {
  it('teaches "hello" before the parts of the body', async () => {
    const { full } = await firstPlan();
    const met = full.steps.flatMap((step) => (step.kind === 'meet-word' ? [step.itemKey] : []));
    assert.deepEqual(met, ['c:first-words.hello:tr:p', 'c:first-words.please:tr:p', 'c:first-words.yes:tr:p']);
  });

  it('holds what the first visit promises, and takes as long', async () => {
    const { full, card } = await firstPlan();
    const kinds = new Set(full.steps.map((step) => step.kind));
    assert.ok(kinds.has('meet-word') && kinds.has('rule') && kinds.has('exercise'));
    for (const lng of ['en', 'de'] as const)
      assert.match(copy('practice', lng)('firstSession.exercises'), new RegExp(`\\b${card.minutes}\\b`, 'u'));
  });
});
