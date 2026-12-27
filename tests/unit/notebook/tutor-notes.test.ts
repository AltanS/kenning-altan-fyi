/** The answers, talks and suggestions that a learner kept: in the list, on their page, and deleted with a way back. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';

import { TutorServicesContext } from '#app/components/model/tutor-services';
import { deleteDocument } from '#app/components/notebook/delete-document';
import { NoteKind } from '#app/components/notebook/note-kind';
import { cardsOf, noteHead, parseNoteBody, type NoteDocumentRow } from '#app/components/notebook/notes-model';
import { SentenceNotesView } from '#app/components/notebook/sentence-notes-view';
import { TutorNoteView } from '#app/components/notebook/tutor-note-view';
import type { TutorContent } from '#app/lib/ai/tutor/content';
import type { TutorNoteBody } from '#app/lib/ai/tutor/contracts';
import { createTutorNotes } from '#app/lib/ai/tutor/notes';
import type { JsonValue } from '#app/lib/json';
import { createMemoryStore } from '#app/lib/store/memory';
import { draw, said } from '../model/draw';
import { GEMMA, markOf, smallTutor, SONNET } from '../model/small-tutor';
import { unit } from '../practice/helpers';

const AT = Date.UTC(2026, 11, 26, 12);
const UNIT = unit(1);
const CONTENT: TutorContent = {
  units: async () => ({ units: [UNIT], tags: [] }),
  scenes: async () => [],
  lexicon: async () => null,
};
const MARK = markOf(SONNET);
const SUGGESTION = {
  id: 's1',
  line: 1,
  said: 'Meine Mutter hat ihn gebackt.',
  better: 'Meine Mutter hat ihn gebacken.',
  note: 'The past form is {gebacken}.',
  changed: [{ from: 'gebackt', to: 'gebacken' }],
};
const LINES = [
  { who: 'partner', text: 'Hallo! Was hast du am Wochenende gemacht?' },
  { who: 'learner', text: 'Meine Mutter hat ihn gebackt.' },
] as const;

const ANSWER: TutorNoteBody = {
  schema: 1,
  anchor: { kind: 'word', lang: 'tr', lemma: 'okul', itemId: null, conceptId: null },
  question: 'Is okulu the school or her school?',
  blocks: [{ kind: 'model', text: 'It can be both.\n{Okulu görüyorum} means that you see it.', mark: MARK }],
  talk: null,
};
const TALK: TutorNoteBody = {
  schema: 1,
  anchor: { kind: 'free', lang: 'de', topic: 'My weekend' },
  question: null,
  blocks: [{ kind: 'model', text: LINES[0].text, mark: MARK }],
  talk: { lines: [...LINES], suggestions: [SUGGESTION] },
};
const BETTER: TutorNoteBody = {
  ...TALK,
  blocks: [{ kind: 'model', text: SUGGESTION.better, mark: MARK }],
  talk: { lines: [], suggestions: [SUGGESTION] },
};

/** The row as the tutor writes it, so that this test breaks when the two sides do not agree. */
async function keptRow(body: TutorNoteBody): Promise<NoteDocumentRow> {
  const store = createMemoryStore();
  const { id } = await createTutorNotes({ store, content: CONTENT, now: () => AT }).keep(body);
  const row = await store.rows.documents.get(id);
  assert.ok(row !== null);
  return { ...row, kind: 'tutor-note' };
}

const listed = async (body: TutorNoteBody) => {
  const row = await keptRow(body);
  const head = noteHead(row);
  return { title: head.title, lang: head.titleLang, line: said(createElement(NoteKind, { head, at: row.at })) };
};

const page = (note: TutorNoteBody) =>
  createElement(
    TutorServicesContext,
    { value: smallTutor().services },
    createElement(TutorNoteView, { note, explain: 'en' }),
  );

describe('a kept note in the list', () => {
  it('is titled with the question, the topic or the line, and says what it is', async () => {
    assert.deepEqual(await listed(ANSWER), { title: ANSWER.question, lang: null, line: 'Answer of a model, 26 December' });
    assert.deepEqual(await listed(TALK), { title: 'My weekend', lang: null, line: 'Talk, German, 26 December' });
    assert.deepEqual(await listed(BETTER), {
      title: SUGGESTION.better,
      lang: 'de',
      line: 'Another way to say it, 26 December',
    });
  });

  it('marks a word that is its own title with its language', async () => {
    const { title, lang } = await listed({ ...ANSWER, question: null });
    assert.deepEqual([title, lang], ['okul', 'tr']);
  });

  it('names a rule in the language that it is explained in', async () => {
    const rule = await listed({ ...ANSWER, anchor: { kind: 'rule', lang: 'tr', unitId: UNIT.id }, question: null });
    assert.deepEqual([rule.title, rule.lang], [UNIT.title.en, 'en']);
  });

  it('never stands there without a title', async () => {
    const talk = await listed({ ...TALK, anchor: { kind: 'free', lang: 'de', topic: null } });
    assert.deepEqual([talk.title, talk.lang], [LINES[0].text, 'de']);
    const blocks = [{ kind: 'model', text: 'Look at {okul|u|}.\nMore.', mark: MARK } as const];
    const week = await listed({ ...ANSWER, anchor: { kind: 'week', lang: 'tr', week: 12 }, question: null, blocks });
    assert.deepEqual([week.title, week.lang], ['Look at okulu.', null]);
  });
});

describe('the page of a kept note', () => {
  it('shows the answer, the model, where the words went, and the way to the word', () => {
    const text = said(page(ANSWER));
    assert.match(text, /^It can be both\. Okulu görüyorum means that you see it\. Claude Sonnet 5\.6/);
    assert.match(text, /We have not tested its answers in Turkish\. What you wrote went to Anthropic\. About Look up okul$/);
    assert.match(draw(page(ANSWER)), /href="\/#[^"]*q=okul/);
  });

  it('says of a model on the device that nothing left it', () => {
    const blocks = [{ kind: 'model', text: 'Yes.', mark: markOf(GEMMA) } as const];
    assert.match(said(page({ ...ANSWER, blocks })), /Written on your device\. What you wrote did not leave it\./);
  });

  it('shows a talk line by line, then what the model would say', () => {
    const text = said(page(TALK));
    assert.match(text, /^Claude Sonnet 5\.6 Hallo! .* You Meine Mutter hat ihn gebackt\./);
    assert.match(text, /What you wrote went to Anthropic\..*Suggestions from Claude Sonnet 5\.6 ?You wrote .* Another way to say it /);
  });

  it('shows a single suggestion without an empty talk', () => {
    const text = said(page(BETTER));
    assert.match(text, /^You wrote Meine Mutter hat ihn gebackt\. Another way to say it Meine Mutter hat ihn gebacken\./);
    assert.doesNotMatch(text, /Suggestions from/);
  });

  it('is unreadable, and no fault, when another app wrote it in another form', async () => {
    const row = await keptRow(ANSWER);
    assert.equal(parseNoteBody(row).kind, 'tutor-note');
    assert.equal(parseNoteBody({ ...row, body: { schema: 2 } }).kind, 'unreadable');
    assert.equal(noteHead({ ...row, body: { schema: 2 } }).title, ANSWER.question);
  });
});

describe('the rule cards behind a kept answer', () => {
  const RULE = { kind: 'rule', lang: 'tr', unitId: UNIT.id } as const;
  const sources = [{ unitId: 'tr.a1.05' }, { unitId: UNIT.id }, { unitId: 'tr.a1.05' }];

  it('are kept with it, and each is named once', async () => {
    const body = parseNoteBody(await keptRow({ ...ANSWER, sources }));
    assert.ok(body.kind === 'tutor-note');
    assert.deepEqual(body.note.sources, sources);
    assert.deepEqual(cardsOf(body.note), ['tr.a1.05', UNIT.id]);
  });

  it('are none in a note from before, which reads as it always did', async () => {
    const row = await keptRow(ANSWER);
    assert.doesNotMatch(JSON.stringify(row.body), /sources/);
    const body = parseNoteBody(row);
    assert.ok(body.kind === 'tutor-note');
    assert.deepEqual(cardsOf(body.note), []);
    assert.match(said(page(body.note)), /^It can be both\. /);
  });

  it('leave out the one that the question was asked at, because "About" leads there', () => {
    assert.deepEqual(cardsOf({ ...ANSWER, anchor: RULE, sources }), ['tr.a1.05']);
    assert.match(draw(page({ ...ANSWER, anchor: RULE })), new RegExp(`href="/practice/course/${UNIT.id}"`));
  });

  it('lead to the part of an own course when the rule is from there', () => {
    const own = { ...RULE, unitId: 'own:c1:p2' };
    assert.match(draw(page({ ...ANSWER, anchor: own })), /href="\/practice\/own\/c1\/p2"/);
  });
});

describe('the notes on a sentence', () => {
  const body = {
    sentence: 'Hallo.',
    lang: 'de',
    translation: 'Hello.',
    translationLang: 'en',
    notes: [],
    modelId: 'm',
  };
  const view = (extra: Record<string, JsonValue>): string => {
    const parsed = parseNoteBody({ kind: 'sentence-notes', body: { ...body, ...extra } });
    assert.ok(parsed.kind === 'sentence-notes');
    const { services } = smallTutor();
    return said(
      createElement(TutorServicesContext, { value: services }, createElement(SentenceNotesView, { notes: parsed.notes })),
    );
  };

  it('name their model, and the old ones the device that all of them came from', () => {
    assert.match(view({ mark: { ...MARK } }), /Claude Sonnet 5\.6.* went to Anthropic\./);
    assert.match(view({}), /Written by a model on this device\./);
  });

  it('stay readable with a mark that this app does not know', () => {
    assert.match(view({ mark: { provider: 'someone-new' } }), /^Hallo\. Hello\./);
  });
});

describe('deleting a kept note', () => {
  it('takes the row away, and the way back brings the same one', async () => {
    const store = createMemoryStore();
    const { id } = await createTutorNotes({ store, content: CONTENT }).keep(ANSWER);
    const doc = await store.rows.documents.get(id);
    assert.ok(doc !== null);
    const undo = await deleteDocument({ store, doc });
    assert.equal(await store.rows.documents.get(id), null);
    await undo();
    const back = await store.rows.documents.get(id);
    assert.deepEqual([back?.title, back?.at, back?.body], [doc.title, doc.at, doc.body]);
  });
});
