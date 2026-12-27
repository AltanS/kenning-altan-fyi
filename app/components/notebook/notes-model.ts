/** Reads a kept document. Its body comes from the server or a model, so it is parsed, never trusted. */
import { z } from 'zod';

import type { SentenceNotesBody } from '#app/lib/ai/contracts';
import { LANGS } from '#app/lib/lang';
import { explanationSchema, type Explanation } from '#app/lib/explanations/schema';
import { roomContentSchema, type RoomContent } from '#app/lib/rooms/content';
import type { DocumentRow } from '#app/lib/store/ports';

const sentenceNotesSchema: z.ZodType<SentenceNotesBody> = z.object({
  sentence: z.string(),
  lang: z.enum(LANGS),
  translation: z.string(),
  translationLang: z.enum(LANGS),
  notes: z.array(z.object({ kind: z.enum(['part', 'example']), words: z.array(z.string()), text: z.string() })),
  modelId: z.string(),
});

/**
 * Own courses are documents too, and stand on a shelf of their own (app/lib/own-course/shelf.ts). A note of the
 * tutor has no view here yet, and nothing writes one yet.
 */
export type NoteDocumentRow = DocumentRow & { kind: Exclude<DocumentRow['kind'], 'own-course' | 'tutor-note'> };

export function isNoteDocument<T extends DocumentRow>(doc: T): doc is T & NoteDocumentRow {
  return doc.kind !== 'own-course' && doc.kind !== 'tutor-note';
}

export type NoteBody =
  | { kind: 'explanation'; answer: Explanation }
  | { kind: 'room'; content: RoomContent }
  | { kind: 'sentence-notes'; notes: SentenceNotesBody }
  /** A question that never got its answer. */
  | { kind: 'unanswered' }
  | { kind: 'unreadable' };

export function parseNoteBody(doc: Pick<NoteDocumentRow, 'kind' | 'body'>): NoteBody {
  if (doc.body === null) return { kind: 'unanswered' };
  if (doc.kind === 'explanation') {
    const parsed = explanationSchema.safeParse(doc.body);
    return parsed.success ? { kind: 'explanation', answer: parsed.data } : { kind: 'unreadable' };
  }
  if (doc.kind === 'room') {
    const parsed = roomContentSchema.safeParse(doc.body);
    return parsed.success ? { kind: 'room', content: parsed.data } : { kind: 'unreadable' };
  }
  const parsed = sentenceNotesSchema.safeParse(doc.body);
  return parsed.success ? { kind: 'sentence-notes', notes: parsed.data } : { kind: 'unreadable' };
}

export const NOTE_KIND_KEYS = {
  explanation: 'kindExplanation',
  room: 'kindRoom',
  'sentence-notes': 'kindSentence',
} as const satisfies Record<NoteDocumentRow['kind'], string>;

/** Copied from the old server tables, so written by a cloud model back then. */
export function isFromBeforeTheUpdate(id: string): boolean {
  return id.startsWith('legacy:');
}

/** A sentence note is titled with the sentence itself. Other titles are the reader's own words, in no known language. */
export function titleLang(doc: Pick<DocumentRow, 'kind' | 'from'>): string | undefined {
  if (doc.kind !== 'sentence-notes') return undefined;
  return doc.from ?? undefined;
}

export function noteDay(at: number, language: string): string {
  // The design writes "4 November". Plain "en" would give the American order.
  const locale = language === 'en' ? 'en-GB' : language;
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(at);
}
