/** The addresses of Practice: which part is open, and what a session asks. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  legacySectionRedirect,
  sectionOf,
  sectionPath,
  topicPath,
  type SectionId,
} from '#app/components/practice/plan/sections';
import {
  backPathOf,
  sessionRequest,
  topicSessionPath,
  VOCAB_SESSION_PATH,
} from '#app/components/practice/session/request';
import { TOPIC_ICONS, topicById, topicOf, TOPICS } from '#app/components/practice/vocab/topics';
import { concepts } from './real-content';

const searchOf = (address: string): URLSearchParams => new URL(address, 'https://example.org').searchParams;
const requestOf = (search: string) => sessionRequest(new URLSearchParams(search));

describe('the parts of Practice', () => {
  it('each have their own top-level address', () => {
    const paths: readonly (readonly [SectionId, string])[] = [
      ['today', '/practice'],
      ['grammar', '/grammar'],
      ['vocabulary', '/vocabulary'],
      ['talk', '/talk'],
    ];
    for (const [section, expected] of paths) {
      assert.equal(sectionPath(section), expected);
    }
  });

  it('still read legacy ?section= parameters, falling back to today', () => {
    assert.equal(sectionOf(new URLSearchParams('section=grammar')), 'grammar');
    assert.equal(sectionOf(new URLSearchParams('section=vocabulary')), 'vocabulary');
    assert.equal(sectionOf(new URLSearchParams('section=talk')), 'talk');
    for (const search of ['', 'section=', 'section=today', 'section=verbs', 'week']) {
      assert.equal(sectionOf(new URLSearchParams(search)), 'today', search);
    }
  });

  it('redirect legacy /practice?section= addresses to the top-level routes', () => {
    assert.equal(legacySectionRedirect(new URLSearchParams('section=grammar')), '/grammar');
    assert.equal(legacySectionRedirect(new URLSearchParams('section=vocabulary')), '/vocabulary');
    assert.equal(legacySectionRedirect(new URLSearchParams('section=vocabulary&topic=food')), '/vocabulary/food');
    assert.equal(legacySectionRedirect(new URLSearchParams('section=vocabulary&topic=dragons')), '/vocabulary');
    assert.equal(legacySectionRedirect(new URLSearchParams('section=talk')), '/talk');
    for (const search of ['', 'section=', 'section=today', 'section=verbs', 'week', 'week&section=grammar', 'topic=food']) {
      assert.equal(legacySectionRedirect(new URLSearchParams(search)), null, search);
    }
  });

  it('address each vocabulary topic under /vocabulary/:topic and validate topic ids', () => {
    assert.equal(topicPath('food'), '/vocabulary/food');
    assert.equal(topicPath('free-time'), '/vocabulary/free-time');
    assert.equal(topicById('food'), 'food');
    assert.equal(topicById('free-time'), 'free-time');
    for (const bad of ['dragons', '', null, undefined]) {
      assert.equal(topicById(bad), null, String(bad));
    }
    assert.equal(topicOf(new URLSearchParams('topic=food')), 'food');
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
    assert.equal(backPathOf({ kind: 'vocab' }), '/vocabulary');
    assert.equal(backPathOf({ kind: 'topic', topicId: 'food' }), '/vocabulary/food');
  });
});
