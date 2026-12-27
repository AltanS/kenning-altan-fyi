/** A typed question on its way through the sign-in at OpenRouter and back. */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import type { AskAnchor } from '#app/components/model/ask-run';
import { holdQuestion, isHeldFor, takeQuestion } from '#app/components/model/held-question';
import { waitingQuestion } from '#app/components/model/waiting-question';

const OKUL: AskAnchor = { kind: 'word', lang: 'tr', lemma: 'okul', itemId: null, conceptId: null };
const EV: AskAnchor = { ...OKUL, lemma: 'ev' };
const RULE: AskAnchor = { kind: 'rule', lang: 'tr', unitId: 'tr.a1.01' };
const WEEK: AskAnchor = { kind: 'week', lang: 'tr', week: 3 };

/** What the sign-in does: it carries the text, and the page that comes back is a new one. */
function signIn(): void {
  const carried = waitingQuestion.read();
  waitingQuestion.keep(null);
  waitingQuestion.keep(carried);
}

describe('a question on its way through a sign-in', () => {
  beforeEach(() => waitingQuestion.keep(null));

  it('comes back at the word that it was asked at, one time', () => {
    holdQuestion(OKUL, 'Why "okulu"?');
    signIn();
    assert.deepEqual([isHeldFor(EV), takeQuestion(EV), takeQuestion(RULE)], [false, null, null]);
    // The word came into practice in the meantime.
    const later = { ...OKUL, itemId: 'i:tr:en:okul', conceptId: 'c1' };
    assert.equal(isHeldFor(later), true);
    assert.equal(takeQuestion(later), 'Why "okulu"?');
    assert.equal(takeQuestion(later), null);
  });

  it('leaves nothing behind when the sheet is closed or nothing was typed', () => {
    holdQuestion(OKUL, 'Why?');
    holdQuestion(OKUL, null);
    assert.equal(waitingQuestion.read(), null);
    holdQuestion(WEEK, 'Why?');
    assert.equal(waitingQuestion.read(), null);
  });

  it('is no fault when another version of the app wrote it in another way', () => {
    for (const text of ['Why?', '{"question":1}']) {
      waitingQuestion.keep(text);
      assert.deepEqual([isHeldFor(OKUL), takeQuestion(OKUL)], [false, null]);
    }
  });
});
