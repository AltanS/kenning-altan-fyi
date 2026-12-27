/** The help of a model after an answer. It explains, it can be asked twice, and it changes no verdict. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement, type ReactElement } from 'react';

import { whoOf } from '#app/components/model/model-line';
import { TutorServicesContext } from '#app/components/model/tutor-services';
import type { LanguageContent } from '#app/components/practice/content/language-content';
import { learnerSetup } from '#app/components/practice/learner/learner-setup';
import { AfterMiss, UncheckedLook, type AfterMissProps } from '#app/components/practice/tutor/after-miss';
import { RuleSources } from '#app/components/practice/tutor/rule-sources';
import { SecondLookBox } from '#app/components/practice/tutor/second-look';
import { lookOf, type Look, type MissAnchor } from '#app/components/practice/tutor/use-second-look';
import { StoreProvider } from '#app/lib/store/use-live';
import { createMemoryStore } from '#app/lib/store/memory';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { draw, said } from '../model/draw';
import { GEMMA, markOf, smallTutor, SONNET } from '../model/small-tutor';
import { content, language, NOW, person } from './helpers';

const nothing = (): void => undefined;
const store = createMemoryStore({ fold: foldCard, now: () => NOW });
const { services } = smallTutor();

const inApp = (view: ReactElement): ReactElement =>
  createElement(StoreProvider, { value: store }, createElement(TutorServicesContext, { value: services }, view));

const anchor: MissAnchor = {
  kind: 'miss',
  lang: 'de',
  itemKey: 's:de:de.a1.01',
  exerciseId: 'de.a1.01.1',
  typed: 'zum',
  right: 'in den',
  errorTag: null,
};
const who = whoOf(SONNET);
const course = content();
const setup = learnerSetup({ profiles: [person, language('course')], items: [], uiLanguage: 'en' });
const note = '{Ich gehe zum Supermarkt} is good German too.';

const afterMiss = (more: Partial<AfterMissProps> = {}): string =>
  said(
    inApp(
      createElement(AfterMiss, {
        anchor,
        who,
        content: course,
        setup,
        canLook: true,
        onTakeOut: nothing,
        hide: createElement('button', null, 'Hide this exercise'),
        ...more,
      }),
    ),
  );

function lookBox(look: Look): ReactElement {
  const props = {
    second: { look, ask: nothing, close: nothing, drop: nothing },
    who,
    lang: 'de',
    ifYes: 'IF YES',
    ifNo: 'IF NO',
  } as const;
  return inApp(createElement(SecondLookBox, props));
}

const answer = (couldBeRight: boolean): Look => ({ step: 'answer', couldBeRight, note, mark: markOf(GEMMA) });

describe('after a miss', () => {
  it('offers a second look only when the miss has no name', () => {
    assert.match(afterMiss(), /^Could mine be right too\? Explain it another way Hide this exercise/u);
    assert.match(afterMiss({ canLook: false }), /^Explain it another way Hide this exercise/u);
  });

  it('says before the first tap where the answer goes', () => {
    assert.match(afterMiss(), /What you write here goes to Anthropic/u);
    assert.match(afterMiss({ who: whoOf(GEMMA) }), /runs on your device/u);
  });
});

describe('our rule card under a note of the model', () => {
  const cards = (unitIds: readonly string[], from: LanguageContent = course): string =>
    said(inApp(createElement(RuleSources, { unitIds, content: from, setup })));

  it('says whose card it is, in the order of the course and once each', () => {
    assert.equal(
      cards(['tr.a1.03', 'tr.a1.01', 'tr.a1.03']),
      'From our card: Unit title 1 From our card: Unit title 3',
    );
  });

  it('is nothing for an answer without a rule, or with one that is not on this device', () => {
    assert.equal(cards([]), '');
    assert.equal(cards(['tr.b1.99']), '');
  });
});

describe('beside an answer that nobody checked', () => {
  it('offers the second look alone', () => {
    const page = said(inApp(createElement(UncheckedLook, { anchor, who })));
    assert.match(page, /^Could mine be right too\? What you write here goes to Anthropic/u);
  });
});

describe('a second look', () => {
  it('says what the model thinks, whose word counts, and who wrote it', () => {
    const yes = said(lookBox(answer(true)));
    assert.match(
      yes,
      /^The model thinks that your answer could be right too\. .*is good German too\. ?IF YES ?Gemma 4 E4B/u,
    );
    assert.match(said(lookBox(answer(false))), /^The model thinks that your answer does not fit here\..*IF NO/u);
    assert.match(draw(lookBox(answer(true))), /<b lang="de"[^>]*>Ich gehe zum Supermarkt/u);
  });

  it('is a line of text while the model reads', () => {
    assert.equal(said(lookBox({ step: 'reading' })), 'The model is reading both answers.');
  });

  it('is never an empty place when no answer came', () => {
    assert.match(said(lookBox({ step: 'refused' })), /no answer that we can show.* Close$/u);
    assert.match(said(lookBox({ step: 'problem', problem: 'offline' })), /no connection.* Try again$/u);
  });

  it('knows each way an answer can end', () => {
    const mark = markOf(SONNET);
    assert.deepEqual(lookOf({ state: 'ok', value: { couldBeRight: true, note }, mark }), {
      step: 'answer',
      couldBeRight: true,
      note,
      mark,
    });
    assert.deepEqual(lookOf({ state: 'refused', failure: 'against-verdict' }), { step: 'refused' });
    assert.deepEqual(lookOf({ state: 'problem', problem: 'stopped' }), { step: 'problem', problem: 'failed' });
    for (const gone of [{ state: 'no-model' }, { state: 'problem', problem: 'not-connected' }] as const)
      assert.deepEqual(lookOf(gone), { step: 'no-model' });
  });
});
