/**
 * The four parts of Practice under its row in the sidebar and in the drawer, and which one a URL lights.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { activePracticeSection, practiceSubItems } from '#app/components/app-sidebar';
import type { SectionId } from '#app/components/practice/plan/sections';
import { sessionRequest, topicSessionPath, VOCAB_SESSION_PATH } from '#app/components/practice/session/request';
import { WEEK_SESSION_PATH } from '#app/components/practice/week/paths';

function sectionAt(address: string): SectionId | null {
  const { pathname, search } = new URL(address, 'https://example.org');
  return activePracticeSection(pathname, search);
}

function assertAll(section: SectionId | null, addresses: readonly string[]): void {
  for (const address of addresses) assert.equal(sectionAt(address), section, address);
}

describe('practiceSubItems', () => {
  it('leads to the four parts, and each address lights its own row', () => {
    assert.deepEqual(
      practiceSubItems.map(({ id, to }) => ({ id, to })),
      [
        { id: 'today', to: '/practice' },
        { id: 'grammar', to: '/grammar' },
        { id: 'vocabulary', to: '/vocabulary' },
        { id: 'talk', to: '/talk' },
      ],
    );
    for (const { id, to } of practiceSubItems) assert.equal(sectionAt(to), id);
  });
});

describe('activePracticeSection', () => {
  it('lights nothing outside of Practice, also when the search names a part or the prefix looks alike', () => {
    assertAll(null, [
      '/',
      '/history',
      '/settings',
      '/super/courses',
      '/practices',
      '/grammars',
      '/vocabularys',
      '/talks',
      '/history?section=grammar',
    ]);
  });

  it('lights Today without a part, or with one that nobody knows', () => {
    assertAll('today', ['/practice', '/practice/', '/practice?section=verbs', '/practice?week']);
  });

  it('keeps Vocabulary lit on /vocabulary, its topics, and legacy ?section=vocabulary links', () => {
    assertAll('vocabulary', [
      '/vocabulary',
      '/vocabulary/',
      '/vocabulary/food',
      '/vocabulary/free-time',
      '/practice?section=vocabulary',
      '/practice?section=vocabulary&topic=food',
    ]);
  });

  it('lights Grammar for /grammar, the course, its units, and legacy ?section=grammar links', () => {
    assertAll('grammar', ['/grammar', '/grammar/', '/practice/course', '/practice/course/a1-4', '/practice?section=grammar']);
  });

  it('lights Talk for /talk, talks, own courses, shared courses, and legacy ?section=talk links', () => {
    assertAll('talk', [
      '/talk',
      '/talk/',
      '/practice?section=talk',
      '/practice/talk/free',
      '/practice/talk/cafe',
      '/practice/own/new',
      '/practice/own/42',
      '/practice/own/42/dialogue',
      '/practice/own/42/words',
      '/practice/shared',
      '/practice/shared/mine',
      '/practice/shared/42',
    ]);
  });

  it('does not take a lookalike for one of those', () => {
    assertAll('today', ['/practice/courses', '/practice/sharedness']);
  });

  it('lights the part that a session practises', () => {
    assertAll('vocabulary', [VOCAB_SESSION_PATH, topicSessionPath('food')]);
    assertAll('grammar', ['/practice/session?unit=a1-4']);
    assertAll('today', ['/practice/session', '/practice/session?plan=short', '/practice/session?vocab=0', WEEK_SESSION_PATH]);
  });

  it('reads a session as the session itself does, also when the address asks twice', () => {
    const parts = { week: 'today', plan: 'today', unit: 'grammar', topic: 'vocabulary', vocab: 'vocabulary' } as const;
    for (const search of ['week&unit=a1-4', 'unit=a1-4&vocab=1', 'unit=&vocab=1', 'unit=', 'topic=dragons', 'topic=', 'topic=food&vocab=1']) {
      const { kind } = sessionRequest(new URLSearchParams(search));
      assert.equal(activePracticeSection('/practice/session', `?${search}`), parts[kind], search);
    }
  });
});
