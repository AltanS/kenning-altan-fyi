/** The slots on the server, and the inner views with fixed props. There is no DOM library here. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { createRoutesStub } from 'react-router';
import { createInstance } from 'i18next';

import { ModelOfferSlot } from '#app/components/model/model-offer-slot';
import { ModelOfferView } from '#app/components/model/model-offer-view';
import { ModelSettingsSlot } from '#app/components/model/model-settings-slot';
import { ModelSettingsView } from '#app/components/model/model-settings-view';
import type { ModelRow } from '#app/components/model/model-pack';
import { SceneTalkSlot } from '#app/components/model/scene-talk-slot';
import { SecondAnswerSlot } from '#app/components/model/second-answer-slot';
import { SecondAnswerView } from '#app/components/model/second-answer-view';
import { SentenceNotesSlot } from '#app/components/model/sentence-notes-slot';
import { NotesBox } from '#app/components/model/sentence-notes-view';
import { GoalPhrases, Script, TalkOffer } from '#app/components/model/talk-views';
import type { Scene } from '#app/lib/tutor/types';
import enExplain from '#app/locales/en/explain.json';
import enSettings from '#app/locales/en/settings.json';
import enTalk from '#app/locales/en/talk.json';
import enWord from '#app/locales/en/word.json';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  lng: 'en',
  resources: { en: { explain: enExplain, settings: enSettings, talk: enTalk, word: enWord } },
  interpolation: { escapeValue: false },
});

const render = (element: ReactElement) => renderToStaticMarkup(createElement(I18nextProvider, { i18n }, element));

const HOSTILE = '<b>x</b>';
const ESCAPED = '&lt;b&gt;x&lt;/b&gt;';

const SCENE: Scene = {
  schema: 1,
  id: 'bakery',
  lang: 'de',
  level: 'A1',
  after: 'u1',
  title: { en: 'Bakery', de: 'Bäckerei' },
  setting: { en: 'You buy bread.', de: 'Du kaufst Brot.' },
  partner: { name: 'Frau Kern', who: { en: 'baker', de: 'Bäckerin' }, address: 'Sie' },
  goals: [
    {
      id: 'buy',
      say: { en: 'Buy bread.', de: 'Kaufe Brot.' },
      phrases: ['ein brot'],
      model: 'Ein Brot, bitte.',
      gloss: { en: 'A loaf, please.', es: 'Un pan, por favor.', tr: 'Bir ekmek, lütfen.' },
    },
  ],
  turns: [],
};

/** Every text of the model, drawn by the view that shows it, with and without a reader. */
const VIEWS: [string, (unread: boolean) => ReactElement][] = [
  [
    'second answer',
    (unread) =>
      createElement(SecondAnswerView, {
        state: { kind: 'ok', text: HOSTILE, unread },
        to: 'tr',
        isWaitingShown: false,
        onAsk: () => {},
      }),
  ],
  [
    'sentence notes',
    (unread) =>
      createElement(NotesBox, {
        lang: 'de',
        translationLang: 'en',
        unread,
        parts: [{ kind: 'part', words: ['eine Jacke'], text: HOSTILE }],
        examples: { phrase: 'Jacke', sentences: ['Die Jacke ist neu.'], unread },
        isWriting: false,
        isKept: false,
        onKeep: () => {},
        onHide: () => {},
      }),
  ],
];

describe('model text on the screen', () => {
  for (const [name, view] of VIEWS) {
    it(name + ' is escaped and carries the mark, with the unread line only when unread', () => {
      const unread = render(view(true));
      assert.ok(unread.includes(ESCAPED), unread);
      assert.ok(!unread.includes(HOSTILE));
      assert.ok(unread.includes(enWord.sourceAi));
      assert.ok(unread.includes(enExplain.unread));
      assert.ok(!render(view(false)).includes(enExplain.unread));
    });
  }

  it('a partner line is escaped and named', () => {
    const markup = render(
      createElement(Script, { scene: SCENE, entries: [{ id: 0, kind: 'partner', text: HOSTILE }], isWaiting: false }),
    );
    assert.ok(markup.includes(ESCAPED));
    assert.ok(markup.includes('Frau Kern'));
    assert.ok(markup.includes(enWord.sourceAi));
  });

  it('the start of a talk carries the mark and the unread line', () => {
    const markup = render(
      createElement(TalkOffer, { scene: SCENE, unread: true, onStart: () => {}, onWritten: () => {} }),
    );
    assert.ok(markup.includes(enWord.sourceAi));
    assert.ok(markup.includes(enExplain.unread));
    // The page that holds the slot shows the setting, and twice is once too often.
    assert.ok(!markup.includes('You buy bread.'));
  });

  it('a phrase that was used says so in words', () => {
    const [goal] = SCENE.goals;
    assert.ok(goal !== undefined);
    const phrases = (used: string[]) => render(createElement(GoalPhrases, { scene: SCENE, used, onUse: () => {} }));
    assert.ok(phrases([goal.id]).includes(enTalk.said));
    assert.ok(!phrases([]).includes(enTalk.said));
  });
});

describe('the copy of the slots', () => {
  const folder = join(import.meta.dirname, '../../../app/components/model');
  const copy = new Map([
    ['explain', new Set(Object.keys(enExplain))],
    ['settings', new Set(Object.keys(enSettings))],
    ['talk', new Set(Object.keys(enTalk))],
    ['word', new Set(Object.keys(enWord))],
  ]);

  // i18next shows the bare key when there is no text for it, and the compiler does not know the keys.
  it('has a text for every key that a component names', () => {
    let count = 0;
    for (const name of readdirSync(folder).filter((file) => file.endsWith('.tsx'))) {
      const code = readFileSync(join(folder, name), 'utf8');
      const own = [...code.matchAll(/useTranslation\('(\w+)'\)/g)].map((match) => match[1]);
      for (const [, key] of code.matchAll(/\bt\('([\w:]+)'/g)) {
        const [text, space] = key.split(':').toReversed();
        const spaces = space === undefined ? own : [space];
        assert.ok(
          spaces.some((candidate) => copy.get(candidate)?.has(text)),
          `${name}: ${key}`,
        );
        count += 1;
      }
    }
    assert.ok(count > 30, `${count} keys`);
  });
});

describe('a slot on the server', () => {
  it('draws nothing before it knows that the feature is open', () => {
    const slots = [
      createElement(SecondAnswerSlot, { text: 'Hallo', from: 'de', to: 'tr', first: 'Merhaba' }),
      createElement(SentenceNotesSlot, {
        sentence: 'Hallo.',
        lang: 'de',
        translation: 'Hello.',
        translationLang: 'en',
        entryId: 'h:1',
      }),
      createElement(ModelOfferSlot),
      createElement(ModelSettingsSlot),
    ];
    for (const slot of slots) assert.equal(render(slot), '');
  });

  it('keeps the written dialogue in place of a talk', () => {
    const written = createElement('p', null, 'written dialogue');
    const props = { scene: SCENE, children: written };
    assert.equal(render(createElement(SceneTalkSlot, props)), '<p>written dialogue</p>');
  });
});

describe('settings and offer', () => {
  const settings = (row: ModelRow) =>
    render(
      createElement(ModelSettingsView, {
        runtime: 'wllama',
        bytes: 4_220_000_000,
        freeBytes: null,
        row,
        onDownload: () => {},
        onPause: () => {},
        onRemove: () => {},
      }),
    );

  it('names the size, the memory and what the pack is doing', () => {
    const markup = settings({ kind: 'paused', done: 1_000_000_000, total: 4_220_000_000 });
    assert.ok(markup.includes('id="ai"'));
    assert.ok(markup.includes('4.22 GB'));
    assert.ok(markup.includes('7 GB'));
    assert.ok(markup.includes('Paused at 1.00 GB of 4.22 GB'));
    assert.ok(!markup.includes('Your browser reports'));
  });

  it('lets a half download be removed, but not a running one', () => {
    const half = { done: 1_000_000_000, total: 4_220_000_000 };
    assert.ok(settings({ kind: 'paused', ...half }).includes(enExplain.settingsRemove));
    assert.ok(!settings({ kind: 'downloading', ...half }).includes(enExplain.settingsRemove));
  });

  it('offers with the size and a link to the settings', () => {
    const Stub = createRoutesStub([
      { path: '/', Component: () => createElement(ModelOfferView, { size: '4.22 GB', onRefuse: () => {} }) },
    ]);
    const markup = render(createElement(Stub));
    assert.ok(markup.includes('4.22 GB'));
    assert.ok(markup.includes('href="/settings#ai"'));
  });
});
