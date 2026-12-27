/** What the learner chose to keep: one document row per answer or talk. Nothing is kept without that tap. */
import { z } from 'zod';

import type { TutorNoteBody, TutorNotes } from '#app/lib/ai/tutor/contracts';
import { PROVIDER_IDS, PLACES } from '#app/lib/ai/model/port';
import { readExplainLang } from '#app/lib/ai/tutor/content';
import { LANGS } from '#app/lib/lang';
import type { DocumentRow, Store } from '#app/lib/store/ports';

const MOST_BYTES = 60_000;

const lang = z.enum(LANGS);

const anchor = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('word'), lang, lemma: z.string(), itemId: z.string().nullable(), conceptId: z.string().nullable() }),
  z.object({ kind: z.literal('sentence'), lang, text: z.string(), translation: z.string(), translationLang: lang, entryId: z.string().nullable() }),
  z.object({ kind: z.literal('rule'), lang, unitId: z.string() }),
  // What the learner typed is not part of a note: the object drops it.
  z.object({ kind: z.literal('miss'), lang, itemKey: z.string(), exerciseId: z.string(), right: z.string() }),
  z.object({ kind: z.literal('scene'), lang, sceneId: z.string() }),
  z.object({ kind: z.literal('free'), lang, topic: z.string().nullable() }),
  z.object({ kind: z.literal('week'), lang, week: z.number() }),
]);

/** The mark of an answer, as a row keeps it. The kept notes on a sentence read it too. */
export const modelMarkSchema = z.object({
  model: z.string(),
  name: z.string().nullable(),
  maker: z.string().nullable(),
  provider: z.enum(PROVIDER_IDS),
  place: z.enum(PLACES),
  family: z.string(),
  cls: z.enum(['small', 'middle', 'capable']),
  standing: z.enum(['read', 'judged', 'weak', 'untested']),
});

const tutorNoteSchema: z.ZodType<TutorNoteBody> = z.object({
  schema: z.literal(1),
  anchor,
  question: z.string().nullable(),
  blocks: z.array(
    z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('written'), from: z.enum(['word-list', 'rule-card', 'error-tag', 'item-why', 'sentence-bank', 'course']), text: z.string(), unitId: z.string().nullable() }),
      z.object({ kind: z.literal('model'), text: z.string(), mark: modelMarkSchema }),
    ]),
  ),
  talk: z
    .object({
      lines: z.array(z.object({ who: z.enum(['partner', 'learner']), text: z.string() })),
      suggestions: z.array(
        z.object({
          id: z.string(),
          line: z.number(),
          said: z.string(),
          better: z.string(),
          note: z.string().nullable(),
          changed: z.array(z.object({ from: z.string(), to: z.string() })),
        }),
      ),
    })
    .nullable(),
});

/** What the list of notes shows: the question, else the thing that was asked about. */
function titleOf({ question, anchor: about }: TutorNoteBody): string {
  if (question !== null) return question;
  switch (about.kind) {
    case 'word':
      return about.lemma;
    case 'sentence':
      return about.text;
    case 'miss':
      return about.right;
    case 'free':
      return about.topic ?? '';
    case 'rule':
    case 'scene':
    case 'week':
      return '';
  }
}

export function createTutorNotes({ store, now = Date.now }: { store: Pick<Store, 'rows'>; now?: () => number }): TutorNotes {
  return {
    // The body may still carry what the learner typed: the schema drops it.
    async keep(body) {
      const kept = tutorNoteSchema.parse(body);
      const json = JSON.stringify(kept);
      if (new TextEncoder().encode(json).length > MOST_BYTES) throw new Error('This is too long to keep as a note.');
      const model = kept.blocks.find((block) => block.kind === 'model')?.mark.model;
      const row: DocumentRow = {
        id: crypto.randomUUID(),
        kind: 'tutor-note',
        at: now(),
        title: titleOf(kept),
        from: kept.anchor.lang,
        to: await readExplainLang(store),
        body: z.json().parse(JSON.parse(json)),
      };
      if (model !== undefined) row.model = model;
      return { id: (await store.rows.documents.put(row)).id };
    },
    async remove(id) {
      await store.rows.documents.remove(id);
    },
  };
}

/** null: a row of another kind, or a form that this build cannot read. */
export function readTutorNote(row: Pick<DocumentRow, 'kind' | 'body'>): TutorNoteBody | null {
  if (row.kind !== 'tutor-note') return null;
  return tutorNoteSchema.safeParse(row.body).data ?? null;
}
