/** What the learner chose to keep: one document row per answer or talk. Nothing is kept without that tap. */
import { z } from 'zod';

import type { TutorNoteBody, TutorNotes } from '#app/lib/ai/tutor/contracts';
import { PROVIDER_IDS, PLACES } from '#app/lib/ai/model/port';
import { readExplainLang, type TutorContent } from '#app/lib/ai/tutor/content';
import { LANGS, type ExplainLang } from '#app/lib/lang';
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
  sources: z.array(z.object({ unitId: z.string() })).optional(),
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
async function titleOf({ question, anchor: about, blocks }: TutorNoteBody, { content, explainIn }: { content: TutorContent; explainIn: ExplainLang }): Promise<string> {
  if (question !== null) return question;
  const unitTitles = async (ids: readonly string[]): Promise<string> => {
    const { units } = await content.units(about.lang);
    return [...new Set(ids)].flatMap((id) => units.find((unit) => unit.id === id)?.title[explainIn] ?? []).join(', ');
  };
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
      return unitTitles([about.unitId]);
    case 'scene':
      // A pack that is gone from the device leaves no name, and the list shows the kind of the note.
      return (await content.scenes(about.lang)).find(({ id }) => id === about.sceneId)?.title[explainIn] ?? '';
    // A week is named by the rules that its written part was about.
    case 'week':
      return unitTitles(blocks.flatMap((block) => (block.kind === 'written' && block.unitId !== null ? [block.unitId] : [])));
  }
}

export function createTutorNotes({ store, content, now = Date.now }: { store: Pick<Store, 'rows'>; content: TutorContent; now?: () => number }): TutorNotes {
  return {
    // The body may still carry what the learner typed: the schema drops it.
    async keep(body) {
      const kept = tutorNoteSchema.parse(body);
      const json = JSON.stringify(kept);
      if (new TextEncoder().encode(json).length > MOST_BYTES) throw new Error('This is too long to keep as a note.');
      const model = kept.blocks.find((block) => block.kind === 'model')?.mark.model;
      const explainIn = await readExplainLang(store);
      const row: DocumentRow = {
        id: crypto.randomUUID(),
        kind: 'tutor-note',
        at: now(),
        title: await titleOf(kept, { content, explainIn }),
        from: kept.anchor.lang,
        to: explainIn,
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
