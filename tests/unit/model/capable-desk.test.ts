/** Capable Translate desk actions: idle rendering, check and explore result views, and stack saves. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement, type ReactElement } from 'react';

import { addWordToStack } from '#app/components/model/add-to-stack';
import {
  CapableDeskActions,
  CheckResultView,
  ExploreResultView,
  type CheckResultViewProps,
  type ExploreResultViewProps,
} from '#app/components/model/capable-desk';
import { TutorServicesContext } from '#app/components/model/tutor-services';
import { infoLine } from '#app/lib/ai/tutor/ask-table';
import type { CheckTranslationResult, CheckVerdict, ExploreEntryResult, TutorModel } from '#app/lib/ai/tutor/contracts';
import type { LexiconPack } from '#app/lib/dictionary/contracts';
import { createLexicon } from '#app/lib/dictionary/lexicon';
import { PageServicesProvider } from '#app/lib/page/services';
import { createMemoryStore } from '#app/lib/store/memory';
import { learnerItemId } from '#app/lib/store/ports';
import { StoreProvider } from '#app/lib/store/use-live';
import { concept, fakeServices } from '../page/fixtures';
import { draw, said } from './draw';
import { markOf, smallTutor, SONNET } from './small-tutor';

const MARK = markOf(SONNET);
const HOSTILE = '<b>x</b>';
const nothing = (): void => undefined;

const PACK: LexiconPack = {
  schema: 1,
  version: 'test',
  phrases: [],
  concepts: [
    concept({
      id: 'station',
      words: {
        en: { lemma: 'station', forms: { pl: 'station|s|' } },
        de: { lemma: 'Bahnhof', article: 'der', gender: 'm' },
        tr: { lemma: 'istasyon', forms: { 'dat.sg': 'istasyon|a|' } },
        es: 'estación',
      },
    }),
  ],
};
const LEXICON = createLexicon(PACK);

const CHECK_INFO = infoLine({ results: [], family: 'claude', move: 'second-translation', lang: 'tr', askHash: '' });
const EXPLORE_INFO = infoLine({ results: [], family: 'claude', move: 'ask-word', lang: 'tr', askHash: '' });

const SAMPLE_CHECK: CheckTranslationResult = {
  verdict: 'better',
  best: 'havai fişek',
  alternatives: [{ text: 'havai fişek gösterisi', nuance: 'Use this for an organized fireworks show.' }],
  note: 'WikDict gave the show phrase, while Feuerwerk on its own is havai fişek.',
  example: { target: 'Yılbaşında havai fişek izledik.', gloss: 'An Silvester haben wir Feuerwerk geschaut.' },
};

const SAMPLE_EXPLORE: ExploreEntryResult = {
  headword: 'havai fişek',
  summary: 'Everyday Turkish expression for fireworks.',
  related: [
    { term: 'havai fişek atmak', gloss: 'Feuerwerk zünden', kind: 'verb', note: 'Common everyday verb.' },
    { term: 'havai fişek gösterisi', gloss: 'Feuerwerksshow', kind: 'compound', note: null },
    { term: 'yılbaşı gecesi', gloss: 'Silvesternacht', kind: 'collocation', note: null },
    { term: 'fişek', gloss: 'Rakete', kind: 'synonym', note: null },
    { term: 'maytap', gloss: 'Wunderkerze', kind: 'related', note: null },
  ],
  examples: [
    { target: 'Bayramda gökyüzünde havai fişekler patladı.', gloss: 'Am Feiertag explodierten Feuerwerke am Himmel.' },
  ],
  watchOut: 'Singular havai fişek is already used collectively for fireworks.',
};

function wrap(element: ReactElement, model: TutorModel | null = SONNET): ReactElement {
  const services = fakeServices({ lexiconPack: async () => PACK });
  const withTutor = createElement(TutorServicesContext, { value: smallTutor({ model }).services }, element);
  const withPage = createElement(PageServicesProvider, { value: services }, withTutor);
  return createElement(StoreProvider, { value: createMemoryStore() }, withPage);
}

describe('CapableDeskActions idle bar', () => {
  const WORD_ANCHOR = { kind: 'word', lang: 'tr', lemma: 'istasyon', itemId: null, conceptId: 'station' } as const;
  const SENTENCE_ANCHOR = {
    kind: 'sentence',
    lang: 'tr',
    text: 'Yılbaşında havai fişek izledik.',
    translation: 'An Silvester haben wir Feuerwerk geschaut.',
    translationLang: 'de',
    entryId: 'e1',
  } as const;

  it('shows both buttons and the connected provider line when a capable model is set', () => {
    const wordText = said(
      wrap(
        createElement(CapableDeskActions, {
          source: 'Bahnhof',
          from: 'de',
          to: 'tr',
          studied: 'tr',
          shown: [{ text: 'istasyon', source: 'list' }],
          isWord: true,
          noteAnchor: WORD_ANCHOR,
          translation: 'istasyon',
          lexicon: LEXICON,
          initialModel: SONNET,
        }),
      ),
    );
    assert.match(wordText, /Check with AI/);
    assert.match(wordText, /Explore word/);
    assert.match(wordText, /Anthropic/);
    assert.doesNotMatch(wordText, /Connect a model/);

    const sentenceText = said(
      wrap(
        createElement(CapableDeskActions, {
          source: 'An Silvester haben wir Feuerwerk geschaut.',
          from: 'de',
          to: 'tr',
          studied: 'tr',
          shown: [{ text: 'Yılbaşında havai fişek izledik.', source: 'guess' }],
          isWord: false,
          noteAnchor: SENTENCE_ANCHOR,
          translation: 'Yılbaşında havai fişek izledik.',
          lexicon: LEXICON,
          initialModel: SONNET,
        }),
      ),
    );
    assert.match(sentenceText, /Check with AI/);
    assert.match(sentenceText, /Explore phrases/);
  });

  it('shows both buttons and the connect hint without a provider line when no model is connected', () => {
    const markup = draw(
      wrap(
        createElement(CapableDeskActions, {
          source: 'Bahnhof',
          from: 'de',
          to: 'tr',
          studied: 'tr',
          shown: [{ text: 'istasyon', source: 'list' }],
          isWord: true,
          noteAnchor: WORD_ANCHOR,
          translation: 'istasyon',
          lexicon: LEXICON,
          initialModel: null,
        }),
        null,
      ),
    );
    assert.match(markup, /Check with AI/);
    assert.match(markup, /Explore word/);
    assert.match(markup, /Connect a model/);
    assert.doesNotMatch(markup, /Anthropic/);
    assert.doesNotMatch(markup, /aria-label="Save /);
  });
});

describe('CheckResultView', () => {
  const renderCheck = (overrides: Partial<CheckResultViewProps> = {}): ReactElement =>
    wrap(
      createElement(CheckResultView, {
        source: 'Feuerwerk',
        from: 'de',
        to: 'tr',
        studied: 'tr',
        value: SAMPLE_CHECK,
        mark: MARK,
        info: CHECK_INFO,
        stackIds: new Set<string>(),
        pendingTerm: null,
        keptNoteId: null,
        isKeeping: false,
        onAddToStack: nothing,
        onKeep: nothing,
        onAgain: nothing,
        onClose: nothing,
        ...overrides,
      }),
    );

  it('draws all three verdict pills clearly', () => {
    const verdicts: [CheckVerdict, string][] = [
      ['good', 'Good match'],
      ['partly', 'Partly right'],
      ['better', 'Better option'],
    ];
    for (const [verdict, label] of verdicts) {
      const text = said(renderCheck({ value: { ...SAMPLE_CHECK, verdict } }));
      assert.match(text, new RegExp(label));
    }
  });

  it('draws best translation, note, alternatives, example, stack states, and footer controls', () => {
    const idleText = said(renderCheck());
    assert.match(idleText, /Better option/);
    assert.match(idleText, /havai fişek/);
    assert.match(idleText, /WikDict gave the show phrase/);
    assert.match(idleText, /havai fişek gösterisi/);
    assert.match(idleText, /Use this for an organized fireworks show\./);
    assert.match(idleText, /Yılbaşında havai fişek izledik\./);
    assert.match(idleText, /An Silvester haben wir Feuerwerk geschaut\./);
    assert.match(idleText, /Add to stack/);
    assert.match(idleText, /Claude Sonnet 5\.6/);
    assert.match(idleText, /Keep Check again Close$/);

    const bestId = learnerItemId({ lang: 'tr', lemma: 'havai fişek', glossLang: 'de' });
    const savedMarkup = draw(renderCheck({ stackIds: new Set([bestId]), keptNoteId: 'note-42' }));
    assert.match(savedMarkup, /In stack/);
    assert.match(savedMarkup, /Kept in your notebook\./);
    assert.match(savedMarkup, /href="\/notes\/note-42"/);
  });

  it('hides the stack button on best when target is not the studied language or text is over 60 chars', () => {
    const wrongSide = said(renderCheck({ studied: 'de' }));
    assert.doesNotMatch(wrongSide, /Add to stack|In stack/);

    const longBest = said(
      renderCheck({
        value: { ...SAMPLE_CHECK, best: 'a'.repeat(61), alternatives: [] },
      }),
    );
    assert.doesNotMatch(longBest, /Add to stack|In stack/);
  });

  it('escapes HTML in model fields', () => {
    const markup = draw(
      renderCheck({
        value: {
          verdict: 'better',
          best: HOSTILE,
          note: HOSTILE,
          alternatives: [{ text: HOSTILE, nuance: HOSTILE }],
          example: { target: HOSTILE, gloss: HOSTILE },
        },
      }),
    );
    assert.ok(!markup.includes(HOSTILE));
    assert.ok(markup.split('&lt;b&gt;x&lt;/b&gt;').length >= 7);
  });
});

describe('ExploreResultView', () => {
  const renderExplore = (overrides: Partial<ExploreResultViewProps> = {}): ReactElement =>
    wrap(
      createElement(ExploreResultView, {
        studied: 'tr',
        glossLang: 'de',
        explainIn: 'en',
        isWord: true,
        value: SAMPLE_EXPLORE,
        mark: MARK,
        info: EXPLORE_INFO,
        stackIds: new Set<string>(),
        pendingTerm: null,
        keptNoteId: null,
        isKeeping: false,
        onAddToStack: nothing,
        onKeep: nothing,
        onClose: nothing,
        ...overrides,
      }),
    );

  it('draws headword, related items with all kind badges, examples, watchOut, stack states, and mini-course link', () => {
    const inStackId = learnerItemId({ lang: 'tr', lemma: 'maytap', glossLang: 'de' });
    const element = renderExplore({ stackIds: new Set([inStackId]) });
    const text = said(element);
    const markup = draw(element);

    assert.match(text, /havai fişek/);
    assert.match(text, /Everyday Turkish expression for fireworks\./);
    assert.match(text, /Verb/);
    assert.match(text, /Compound/);
    assert.match(text, /Collocation/);
    assert.match(text, /Synonym/);
    assert.match(text, /Related/);
    assert.match(text, /Common everyday verb\./);
    assert.match(text, /Add to stack/);
    assert.match(text, /In stack/);
    assert.match(text, /Bayramda gökyüzünde havai fişekler patladı\./);
    assert.match(text, /Watch out/);
    assert.match(text, /already used collectively/);
    assert.match(text, /Make a mini-course/);
    assert.match(markup, /href="\/#q=havai\+fi%C5%9Fek\+atmak&amp;from=tr&amp;to=de"/);
    assert.match(markup, /href="\/practice\/own\/new#new=1&amp;wish=.*&amp;lang=tr&amp;explainIn=en&amp;size=lesson"/);
  });

  it('omits the watch-out box when watchOut is null', () => {
    const text = said(renderExplore({ value: { ...SAMPLE_EXPLORE, watchOut: null } }));
    assert.doesNotMatch(text, /Watch out/);
  });

  it('escapes HTML in all explored fields', () => {
    const markup = draw(
      renderExplore({
        value: {
          headword: HOSTILE,
          summary: HOSTILE,
          related: [{ term: HOSTILE, gloss: HOSTILE, kind: 'related', note: HOSTILE }],
          examples: [{ target: HOSTILE, gloss: HOSTILE }],
          watchOut: HOSTILE,
        },
      }),
    );
    assert.ok(!markup.includes(HOSTILE));
    assert.ok(markup.split('&lt;b&gt;x&lt;/b&gt;').length >= 9);
  });
});

describe('addWordToStack', () => {
  it('creates a new tutor item, links lexicon concepts when found, and trims lemma and gloss', async () => {
    const store = createMemoryStore();
    const added = await addWordToStack({
      store,
      lexicon: LEXICON,
      lang: 'tr',
      glossLang: 'de',
      lemma: '  istasyon  ',
      gloss: '  Bahnhof  ',
      context: 'İstasyon yakında.',
      contextGloss: 'Der Bahnhof ist in der Nähe.',
      now: () => 1_700_000_000_000,
    });

    const expectedId = learnerItemId({ lang: 'tr', lemma: 'istasyon', glossLang: 'de' });
    assert.deepEqual(added, { id: expectedId, state: 'added' });

    const saved = await store.rows.items.get(expectedId);
    assert.ok(saved !== null);
    assert.equal(saved.lemma, 'istasyon');
    assert.equal(saved.gloss, 'Bahnhof');
    assert.equal(saved.glossSource, 'list');
    assert.equal(saved.conceptId, 'station');
    assert.equal(saved.source, 'tutor');
    assert.equal(saved.entryId, null);
    assert.equal(saved.context, 'İstasyon yakında.');
    assert.equal(saved.contextGloss, 'Der Bahnhof ist in der Nähe.');
    assert.equal(saved.contextForm, null);
    assert.equal(saved.addedAt, 1_700_000_000_000);
    assert.equal(saved.lookups, 1);
    assert.equal(saved.lastLookupAt, 1_700_000_000_000);
  });

  it('uses glossSource own when no lexicon concept matches and matches inflected forms via lexicon.forms', async () => {
    const store = createMemoryStore();
    const unknown = await addWordToStack({
      store,
      lexicon: LEXICON,
      lang: 'tr',
      glossLang: 'de',
      lemma: 'maytap',
      gloss: 'Wunderkerze',
      now: () => 500,
    });
    assert.equal(unknown.state, 'added');
    const unknownRow = await store.rows.items.get(unknown.id);
    assert.equal(unknownRow?.conceptId, null);
    assert.equal(unknownRow?.glossSource, 'own');

    const inflected = await addWordToStack({
      store,
      lexicon: LEXICON,
      lang: 'tr',
      glossLang: 'de',
      lemma: 'istasyona',
      gloss: 'zum Bahnhof',
      now: () => 600,
    });
    const inflectedRow = await store.rows.items.get(inflected.id);
    assert.equal(inflectedRow?.conceptId, 'station');
    assert.equal(inflectedRow?.glossSource, 'list');
  });

  it('preserves existing item metadata and fills missing gloss and context when already present', async () => {
    const store = createMemoryStore();
    const id = learnerItemId({ lang: 'tr', lemma: 'havai fişek', glossLang: 'de' });
    await store.rows.items.put({
      id,
      lang: 'tr',
      lemma: 'havai fişek',
      glossLang: 'de',
      gloss: '',
      glossSource: 'device',
      conceptId: null,
      source: 'looked-up',
      entryId: 'entry-1',
      context: null,
      contextGloss: null,
      contextForm: null,
      addedAt: 100,
      lookups: 3,
      lastLookupAt: 200,
      local: { gloss: 'Feuerwerksshow' },
    });

    const filled = await addWordToStack({
      store,
      lexicon: LEXICON,
      lang: 'tr',
      glossLang: 'de',
      lemma: 'havai fişek',
      gloss: 'Feuerwerk',
      context: 'Havai fişek izledik.',
      contextGloss: 'Wir haben Feuerwerk geschaut.',
      now: () => 999,
    });
    assert.deepEqual(filled, { id, state: 'already' });

    const afterFirst = await store.rows.items.get(id);
    assert.equal(afterFirst?.addedAt, 100);
    assert.equal(afterFirst?.lookups, 3);
    assert.equal(afterFirst?.lastLookupAt, 200);
    assert.equal(afterFirst?.source, 'looked-up');
    assert.equal(afterFirst?.entryId, 'entry-1');
    assert.deepEqual(afterFirst?.local, { gloss: 'Feuerwerksshow' });
    assert.equal(afterFirst?.gloss, 'Feuerwerk');
    assert.equal(afterFirst?.glossSource, 'own');
    assert.equal(afterFirst?.context, 'Havai fişek izledik.');
    assert.equal(afterFirst?.contextGloss, 'Wir haben Feuerwerk geschaut.');

    // A second tap preserves the now-filled gloss and context without overwriting them.
    const second = await addWordToStack({
      store,
      lexicon: LEXICON,
      lang: 'tr',
      glossLang: 'de',
      lemma: 'havai fişek',
      gloss: 'Anderes Wort',
      context: 'Andere Zeile.',
      contextGloss: 'Anderer Satz.',
      now: () => 1200,
    });
    assert.deepEqual(second, { id, state: 'already' });
    const afterSecond = await store.rows.items.get(id);
    assert.equal(afterSecond?.gloss, 'Feuerwerk');
    assert.equal(afterSecond?.context, 'Havai fişek izledik.');
    assert.equal(afterSecond?.contextGloss, 'Wir haben Feuerwerk geschaut.');
  });
});
