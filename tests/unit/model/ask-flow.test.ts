/** What stands in the box of a question at each step. The steps themselves are in ask-run.test.ts. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';

import { AskFlow } from '#app/components/model/ask-flow';
import { createAskRun, type AskAnchor, type AskRun, type AskStep, type Exchange } from '#app/components/model/ask-run';
import { AskSlot } from '#app/components/model/ask-slot';
import type { Arrival } from '#app/components/model/ask-waiting';
import { TutorServicesContext } from '#app/components/model/tutor-services';
import { useAsk, type Ask } from '#app/components/model/use-ask';
import { isOfferDue } from '#app/components/model/use-tutor-offer';
import { createMemoryStore } from '#app/lib/store/memory';
import { StoreProvider } from '#app/lib/store/use-live';
import { draw, said } from './draw';
import { GEMMA, markOf, smallTutor, SONNET } from './small-tutor';

const nothing = (): void => undefined;
const WORD: AskAnchor = { kind: 'word', lang: 'tr', lemma: 'okul', itemId: null, conceptId: null };
const MISS: AskAnchor = {
  kind: 'miss',
  lang: 'de',
  itemKey: 'i',
  exerciseId: 'e',
  typed: 'in der Küche',
  right: 'in die Küche',
  errorTag: null,
};
const PLURAL = { kind: 'written', from: 'word-list', text: '{okul|lar|} plural', unitId: null } as const;

function flow(
  step: AskStep,
  {
    anchor = WORD,
    arrival = null,
    before = [],
  }: { anchor?: AskAnchor; arrival?: Arrival | null; before?: Exchange[] } = {},
) {
  const { services } = smallTutor();
  const { tutor, notes } = services;
  const ask: Ask = {
    run: createAskRun({ anchor, tutor, notes, arrival: services.arrival, onFault: nothing }),
    state: { ...step, before },
    infoOf: ({ family, cls }) => tutor.infoOf({ family, cls, move: 'ask-word', lang: anchor.lang }),
    arrival,
    pause: nothing,
    goOn: nothing,
    keep: nothing,
    drop: nothing,
    openSheet: nothing,
    sheet: null,
  };
  return createElement(StoreProvider, { value: createMemoryStore() }, createElement(AskFlow, { ask }));
}

const exchange = (noteId: string | null, question: string | null = 'Why?'): Exchange => ({
  id: 1,
  question,
  mark: markOf(SONNET),
  sentences: ['One.'],
  unitIds: [],
  noteId,
});
const answered = (noteId: string | null, question?: string | null): AskStep => ({
  step: 'answer',
  ...exchange(noteId, question),
});

describe('the box of a question', () => {
  it('asks about the word, in its language', () => {
    const element = flow({ step: 'field', model: SONNET, draft: '' });
    assert.match(said(element), /Your question about okul/);
    assert.match(draw(element), /<span lang="tr">okul<\/span>/);
  });

  it('writes the question above its answer, also the one that was a button', () => {
    assert.match(said(flow(answered(null))), /^Why\? One\. Claude Sonnet 5\.6/);
    assert.match(said(flow(answered(null, null))), /^What should I know about this word\? One\./);
  });

  it('has no title and no field after a miss', () => {
    const text = said(flow(answered(null, null), { anchor: MISS }));
    assert.match(text, /^One\. /);
    assert.match(text, /Keep Not right$/);
  });

  it('offers to keep, and then leads to the note', () => {
    assert.match(said(flow(answered(null))), /Keep Not right Ask something else$/);
    assert.match(said(flow(answered('n1'))), /Kept in your notebook\. Open it Ask something else$/);
  });

  it('leaves the answer above the field of the next question, still to be kept', () => {
    const field: AskStep = { step: 'field', model: SONNET, draft: '' };
    const text = said(flow(field, { before: [exchange(null)] }));
    assert.match(
      text,
      /^Why\? One\. Claude Sonnet 5\.6.* Keep What you write here goes to Anthropic.* Your question about okul/,
    );
    assert.doesNotMatch(text, /Not right|Ask something else/);
    assert.match(said(flow(field, { before: [exchange('n1')] })), /Kept in your notebook\. Open it What you write/);
  });

  it('answers without a model from the word list, and says that there could be one', () => {
    const text = said(flow({ step: 'none', written: [PLURAL] }));
    assert.match(text, /^What the word list knows okullar ?plural A model can answer your own questions here\./);
    assert.match(text, /See how Not now Close$/);
  });

  it('never answers a tap with an empty box', () => {
    assert.match(said(flow({ step: 'none', written: [] })), /See how/);
  });

  it('holds the question on the page while the model is on its way', () => {
    const arrival = { doneBytes: 1_200_000_000, totalBytes: 3_400_000_000, isPaused: false };
    const text = said(flow({ step: 'held', question: 'Why?' }, { arrival }));
    assert.match(text, /^Why\? The model is on its way, 1\.2 GB of 3\.4 GB\./);
    assert.match(said(flow({ step: 'held', question: 'Why?' })), /^Why\? A model can answer .* See how Close$/);
  });

  it('leaves the written voice when no answer passed', () => {
    const text = said(flow({ step: 'refused', question: 'Why?', written: [PLURAL] }));
    assert.match(text, /^Why\? What the word list knows .* The model gave no answer that we can show\./);
  });

  it('says what went wrong under the question', () => {
    const text = said(flow({ step: 'problem', question: 'Why?', model: GEMMA, problem: 'too-long' }));
    assert.match(text, /^Why\? This is too long for Gemma 4 E4B\./);
  });
});

describe('the row under a card', () => {
  it('is one quiet row before the first tap', () => {
    const { services } = smallTutor();
    const row = createElement(
      StoreProvider,
      { value: createMemoryStore() },
      createElement(TutorServicesContext, { value: services }, createElement(AskSlot, { anchor: WORD })),
    );
    assert.equal(said(row), 'Ask about this word');
  });
});

/** One visit to a page. Leaving it is not seen here: a server runs no effects. */
function visit(kept: Map<string, AskRun> | undefined, anchor: AskAnchor): AskRun {
  const runs: AskRun[] = [];
  function Page() {
    runs.push(useAsk(anchor, kept).run);
    return null;
  }
  const { services } = smallTutor();
  draw(
    createElement(
      StoreProvider,
      { value: createMemoryStore() },
      createElement(TutorServicesContext, { value: services }, createElement(Page)),
    ),
  );
  const [run] = runs;
  assert.ok(run !== undefined);
  return run;
}

describe('a text that stands without a tap', () => {
  it('is the same run at the next visit, and another one for another week', () => {
    const kept = new Map<string, AskRun>();
    const week = { kind: 'week', lang: 'tr', week: 12 } as const;
    const first = visit(kept, week);
    assert.equal(visit(kept, { ...week }), first);
    assert.notEqual(visit(kept, { ...week, week: 13 }), first);
  });

  it('is a new run where nobody asked to keep it', () => {
    assert.notEqual(visit(undefined, WORD), visit(undefined, WORD));
  });
});

describe('the line that offers a model unasked', () => {
  it('waits for five sentences, and never comes after an answer', () => {
    const facts = { translated: 5, offer: undefined };
    assert.equal(isOfferDue(facts), true);
    assert.equal(isOfferDue({ ...facts, offer: 'unseen' }), true);
    assert.equal(isOfferDue({ ...facts, translated: 4 }), false);
    assert.equal(isOfferDue({ ...facts, translated: undefined }), false);
    assert.equal(isOfferDue({ ...facts, offer: 'refused' }), false);
    assert.equal(isOfferDue({ ...facts, offer: 'accepted' }), false);
  });
});
