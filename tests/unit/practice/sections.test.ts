/** The addresses of Practice: which part is open, and what a session asks. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { sectionOf, sectionPath, topicPath, type SectionId } from '#app/components/practice/plan/sections';
import {
  backPathOf,
  sessionRequest,
  topicSessionPath,
  VOCAB_SESSION_PATH,
} from '#app/components/practice/session/request';
import { TOPIC_ICONS, topicOf, TOPICS } from '#app/components/practice/vocab/topics';
import { concepts } from './real-content';

const searchOf = (address: string): URLSearchParams => new URL(address, 'https://example.org').searchParams;
const requestOf = (search: string) => sessionRequest(new URLSearchParams(search));

describe('the parts of Practice', () => {
  it('are named by the address, and lead back to themselves', () => {
    const sections: SectionId[] = ['today', 'grammar', 'vocabulary', 'talk'];
    for (const section of sections) assert.equal(sectionOf(searchOf(sectionPath(section))), section);
  });

  it('open on today without a name, or with one that nobody knows', () => {
    assert.equal(sectionPath('today'), '/practice');
    for (const search of ['', 'section=', 'section=verbs', 'week']) {
      assert.equal(sectionOf(new URLSearchParams(search)), 'today', search);
    }
  });

  it('keep the open topic in the address of Vocabulary', () => {
    const search = searchOf(topicPath('food'));
    assert.equal(sectionOf(search), 'vocabulary');
    assert.equal(topicOf(search), 'food');
    assert.equal(topicOf(new URLSearchParams('section=vocabulary&topic=dragons')), null);
  });

  it('know every topic of the word list', () => {
    const inList = new Set(concepts.map(({ topic }) => topic));
    assert.deepEqual([...inList].toSorted(), TOPICS.toSorted());
    assert.deepEqual(Object.keys(TOPIC_ICONS).toSorted(), TOPICS.toSorted());
  });
});

describe('what a session asks', () => {
  it('is the plan, a unit or the week, as before', () => {
    assert.deepEqual(requestOf(''), { kind: 'plan', isShort: false });
    assert.deepEqual(requestOf('plan=short'), { kind: 'plan', isShort: true });
    assert.deepEqual(requestOf('unit=tr.a1.01'), { kind: 'unit', unitId: 'tr.a1.01' });
    assert.deepEqual(requestOf('unit='), { kind: 'plan', isShort: false });
    assert.deepEqual(requestOf('week'), { kind: 'week' });
    // The older addresses win over the newer ones.
    assert.deepEqual(requestOf('unit=tr.a1.01&vocab=1'), { kind: 'unit', unitId: 'tr.a1.01' });
    assert.deepEqual(requestOf('week&topic=food'), { kind: 'week' });
  });

  it('is the words of the learner, or the words of one topic', () => {
    assert.deepEqual(sessionRequest(searchOf(VOCAB_SESSION_PATH)), { kind: 'vocab' });
    assert.deepEqual(sessionRequest(searchOf(topicSessionPath('food'))), { kind: 'topic', topicId: 'food' });
    assert.deepEqual(requestOf('topic=free-time'), { kind: 'topic', topicId: 'free-time' });
  });

  it('is words, and never the plan of today, for a topic that nobody knows', () => {
    assert.deepEqual(requestOf('topic=dragons'), { kind: 'vocab' });
    assert.deepEqual(requestOf('vocab=0'), { kind: 'plan', isShort: false });
  });

  it('leads back to where it was opened', () => {
    assert.equal(backPathOf({ kind: 'plan', isShort: false }), '/practice');
    assert.equal(backPathOf({ kind: 'unit', unitId: 'tr.a1.01' }), '/practice');
    assert.equal(backPathOf({ kind: 'week' }), '/practice');
    assert.equal(backPathOf({ kind: 'vocab' }), '/practice?section=vocabulary');
    assert.equal(backPathOf({ kind: 'topic', topicId: 'food' }), '/practice?section=vocabulary&topic=food');
  });
});
