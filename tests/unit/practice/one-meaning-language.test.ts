/**
 * A learner reads meanings in one language. This goes over the whole content: each of the four courses with each of
 * the three languages a meaning can have.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LanguageContent } from '#app/components/practice/content/language-content';
import { coursePackOf } from '#app/components/practice/content/language-content';
import { ownWordRows } from '#app/components/practice/course/own-words';
import { learnerSetup, pickGloss } from '#app/components/practice/learner/learner-setup';
import { rowMeaning } from '#app/components/practice/learner/word-meaning';
import { readPlan } from '#app/components/practice/plan/read-plan';
import { startSession, type StartedSession } from '#app/components/practice/session/start-session';
import type { Task } from '#app/components/practice/session/task';
import { glossOf } from '#app/lib/dictionary/lookup';
import { LANGS, type Lang } from '#app/lib/lang';
import { createMemoryStore } from '#app/lib/store/memory';
import { learnerItemId, type LanguageProfile, type LearnerItem, type Store } from '#app/lib/store/ports';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import type { ExerciseItem } from '#app/lib/tutor/types';
import { answer } from '../tutor/events';
import { NOW, person, plannerFor, TODAY, word } from './helpers';
import { concepts, realContent } from './real-content';

type Gloss = ExerciseItem['gloss'];

const contents = new Map<Lang, LanguageContent>(LANGS.map((lang) => [lang, realContent(lang)]));
const pairs = LANGS.flatMap((lang) =>
  LANGS.filter((other) => other !== lang).map((glossLang) => ({ lang, glossLang })),
);

function contentOf(lang: Lang): LanguageContent {
  const found = contents.get(lang);
  assert.ok(found !== undefined);
  return found;
}

/** Everything a course and its talks say with a meaning. */
function glossesOf(content: LanguageContent): { id: string; gloss: Gloss }[] {
  const pack = coursePackOf(content);
  assert.ok(pack !== null && pack.units.length === 12 && pack.scenes.length > 0);
  const ofUnits = pack.units.flatMap(({ id, items, rule }) => [
    ...items.map((item) => ({ id: item.id, gloss: item.gloss })),
    ...rule.examples.map(({ gloss }) => ({ id: `${id} example`, gloss })),
    ...(rule.mix ?? []).map(({ gloss }) => ({ id: `${id} mix`, gloss })),
  ]);
  const ofScenes = pack.scenes.flatMap(({ id, goals, turns }) =>
    [...goals, ...turns].map(({ gloss }) => ({ id: `talk ${id}`, gloss })),
  );
  return [...ofUnits, ...ofScenes];
}

/** Words of the list that were looked up in a language each, in turn, as on a phone that changed its language. */
function mixedWords(lang: Lang, count: number): LearnerItem[] {
  const others = LANGS.filter((other) => other !== lang);
  const vocab = new Set(coursePackOf(contentOf(lang))?.units.flatMap((unit) => unit.vocab));
  return concepts
    .filter(({ id }) => vocab.has(id))
    .slice(0, count)
    .map(({ id, words, example }, index) => {
      const { lemma } = words[lang];
      const glossLang = others[index % others.length] ?? lang;
      return word(lemma, {
        id: learnerItemId({ lang, lemma, glossLang }),
        lang,
        glossLang,
        gloss: words[glossLang].lemma,
        conceptId: id,
        context: example[lang],
        contextGloss: example[glossLang],
        lastLookupAt: NOW - index,
      });
    });
}

const profileOf = (lang: Lang, glossLang: Lang): LanguageProfile => ({
  id: lang,
  kind: 'language',
  glossLang,
  size: 'normal',
  source: 'course',
  startUnit: `${lang}.a1.01`,
});

async function storeOf(profile: LanguageProfile | null, words: readonly LearnerItem[], lang: Lang): Promise<Store> {
  const store = createMemoryStore({ fold: foldCard, now: () => NOW });
  await store.kv.set('deviceId', 'phone');
  await store.rows.profile.put({ ...person, activeLang: lang });
  if (profile !== null) await store.rows.profile.put(profile);
  for (const row of words) {
    await store.rows.items.put(row);
    const itemKey = `w:${row.lang}:${row.lemma}:${row.glossLang}:r`;
    await store.reviews.append(answer({ id: row.id, itemKey, day: TODAY - 4 }));
  }
  return store;
}

async function session(store: Store, content: LanguageContent): Promise<StartedSession> {
  const setup = learnerSetup({
    profiles: await store.rows.profile.list(),
    items: await store.rows.items.list(),
    uiLanguage: 'en',
  });
  return startSession({
    store,
    planner: plannerFor(store, content),
    content,
    setup,
    request: { kind: 'plan', isShort: false },
    clock: { now: NOW, isConfirmed: true },
    readWeek: async () => null,
  });
}

/** The languages in which a task says what something means. */
function meaningLangs(task: Task, glossLang: Lang): (Lang | 'none')[] {
  if (task.kind === 'exercise') return [pickGloss(task.item.gloss, { glossLang })?.lang ?? 'none'];
  return task.kind === 'rule' || task.kind === 'topic' ? [] : [task.word.gloss?.lang ?? 'none'];
}

describe('the content', () => {
  for (const { lang, glossLang } of pairs) {
    it(`has every meaning of the ${lang} course in ${glossLang}`, () => {
      const missing = glossesOf(contentOf(lang)).filter(({ gloss }) => pickGloss(gloss, { glossLang }) === null);
      assert.deepEqual(missing, []);
    });
  }
});

describe('a learner whose words were looked up in three languages', () => {
  for (const { lang, glossLang } of pairs) {
    it(`reads ${lang} words only in ${glossLang}: on the cards, in the tables of own words and in the session`, async () => {
      const content = contentOf(lang);
      const words = mixedWords(lang, 60);
      assert.equal(new Set(words.map((row) => row.glossLang)).size, 3);

      const meanings = words.map((row) => rowMeaning(row, { content, glossLang })?.gloss);
      assert.deepEqual(new Set(meanings.map((gloss) => gloss?.lang)), new Set([glossLang]));

      const units = coursePackOf(content)?.units ?? [];
      const rows = units.flatMap((unit) => ownWordRows({ unit, rows: words, content, setup: { glossLang } }));
      for (const { lemma, gloss } of rows) {
        assert.equal(gloss.lang, glossLang);
        const known = new Set(
          content.sensesOf(lemma).flatMap((sense) => glossOf({ concept: sense }, glossLang).split(', ')),
        );
        for (const text of gloss.text.split(', ')) assert.ok(known.has(text), `${lemma} = ${gloss.text}`);
      }

      const { queue } = await session(await storeOf(profileOf(lang, glossLang), words.slice(0, 12), lang), content);
      const asked = queue.filter(({ task }) => task.kind !== 'rule' && task.kind !== 'exercise');
      assert.ok(asked.length > 0, 'the session asks none of the words');
      const langs = queue.flatMap(({ task }) => meaningLangs(task, glossLang));
      assert.deepEqual(new Set(langs), new Set([glossLang]));
    });
  }

  it('sees the table of the walk in one language: bread and key, not bread and Schlüssel', () => {
    const content = contentOf('tr');
    const looked = [
      word('ekmek', { conceptId: 'bread', gloss: 'bread', lastLookupAt: NOW }),
      word('anahtar', { conceptId: 'key.lock', glossLang: 'de', gloss: 'Schlüssel', lastLookupAt: NOW - 1 }),
    ];
    const accusative = coursePackOf(content)?.units.find(({ triggers }) => triggers?.slots.includes('acc.sg') === true);
    assert.ok(accusative !== undefined);
    const rows = ownWordRows({ unit: accusative, rows: looked, content, setup: { glossLang: 'en' } });
    assert.deepEqual(
      rows.map(({ lemma, gloss }) => [lemma, gloss]),
      [
        ['ekmek', { text: 'bread', lang: 'en' }],
        ['anahtar', { text: 'key', lang: 'en' }],
      ],
    );
  });
});

describe('a word without a meaning in the language of the learner', () => {
  const known = word('ekmek', { conceptId: 'bread', gloss: 'bread' });
  const unknown = word('zımbırtı', {
    id: learnerItemId({ lang: 'tr', lemma: 'zımbırtı', glossLang: 'de' }),
    glossLang: 'de',
    gloss: 'Dingsda',
    glossSource: 'own',
  });
  const own: LanguageProfile = { ...profileOf('tr', 'en'), source: 'own', startUnit: null };

  it('is not asked, and no number on a page counts it', async () => {
    const content = contentOf('tr');
    const store = await storeOf(own, [known, unknown], 'tr');
    const { queue } = await session(store, content);
    const lemmas = queue.flatMap(({ task }) =>
      task.kind === 'flip' || task.kind === 'recall' ? [task.word.lemma] : [],
    );
    assert.deepEqual(lemmas, ['ekmek']);
    const planner = plannerFor(store, content);
    const read = () => readPlan(store, { planner, content, profile: null, glossLang: 'en', now: NOW });
    const { steps } = (await read()).today.full;
    assert.equal(steps.length, queue.length);
    const itemKey = steps[0]?.itemKey ?? '';
    await store.reviews.append(answer({ id: 'miss', itemKey, day: TODAY, rating: 'again' }));
    await store.reviews.append(answer({ id: 'second', itemKey, day: TODAY, retry: true }));
    const page = await read();
    assert.equal(page.today.card.state, 'done');
    assert.equal(page.dueTomorrow.words, 1);
  });

  it('comes back with the language it was looked up in', async () => {
    const store = await storeOf({ ...own, glossLang: 'de' }, [known, unknown], 'tr');
    const { queue } = await session(store, contentOf('tr'));
    const glosses = queue.flatMap(({ task }) =>
      task.kind === 'flip' || task.kind === 'recall' ? [task.word.gloss?.text] : [],
    );
    assert.deepEqual(glosses.toSorted(), ['Brot', 'Dingsda']);
  });
});
