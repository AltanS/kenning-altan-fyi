/** Reads a kept document. Its body comes from the server or a model, so it is parsed, never trusted. */
import { z } from 'zod';

import type { MarkedNotesBody } from '#app/components/model/sentence-notes-run';
import type { Suggestion, TutorNoteBody } from '#app/lib/ai/tutor/contracts';
import { unmarked } from '#app/lib/ai/tutor/marked-text';
import { modelMarkSchema, readTutorNote } from '#app/lib/ai/tutor/notes';
import { LANGS, type Lang } from '#app/lib/lang';
import { explanationSchema, type Explanation } from '#app/lib/explanations/schema';
import { roomContentSchema, type RoomContent } from '#app/lib/rooms/content';
import type { DocumentRow } from '#app/lib/store/ports';

const sentenceNotesSchema: z.ZodType<MarkedNotesBody> = z.object({
  sentence: z.string(),
  lang: z.enum(LANGS),
  translation: z.string(),
  translationLang: z.enum(LANGS),
  notes: z.array(z.object({ kind: z.enum(['part', 'example']), words: z.array(z.string()), text: z.string() })),
  modelId: z.string(),
  // Notes from before the tutor have none. A mark of a newer app costs the line about the model and not the note.
  mark: modelMarkSchema.optional().catch(undefined),
});

/** Own courses are documents too, and stand on a shelf of their own (app/lib/own-course/shelf.ts). */
export type NoteDocumentRow = DocumentRow & { kind: Exclude<DocumentRow['kind'], 'own-course'> };

export function isNoteDocument<T extends DocumentRow>(doc: T): doc is T & NoteDocumentRow {
  return doc.kind !== 'own-course';
}

export type NoteBody =
  | { kind: 'explanation'; answer: Explanation }
  | { kind: 'room'; content: RoomContent }
  | { kind: 'sentence-notes'; notes: MarkedNotesBody }
  | { kind: 'tutor-note'; note: TutorNoteBody }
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
  if (doc.kind === 'tutor-note') {
    const note = readTutorNote(doc);
    return note === null ? { kind: 'unreadable' } : { kind: 'tutor-note', note };
  }
  const parsed = sentenceNotesSchema.safeParse(doc.body);
  return parsed.success ? { kind: 'sentence-notes', notes: parsed.data } : { kind: 'unreadable' };
}

const KIND_KEYS = {
  explanation: 'notebook:kindExplanation',
  room: 'notebook:kindRoom',
  'sentence-notes': 'notebook:kindSentence',
} as const satisfies Record<Exclude<NoteDocumentRow['kind'], 'tutor-note'>, string>;

/** One line of the learner with another way to say it, kept by itself. null for every other note. */
export function onlySuggestion({ talk }: TutorNoteBody): Suggestion | null {
  if (talk === null || talk.lines.length > 0) return null;
  return talk.suggestions[0] ?? null;
}

/** The rule cards behind an answer, once each. The card that the question was asked at has its own link on the page. */
export function cardsOf({ anchor, sources = [] }: TutorNoteBody): string[] {
  const asked = anchor.kind === 'rule' ? anchor.unitId : null;
  return [...new Set(sources.map(({ unitId }) => unitId))].filter((unitId) => unitId !== asked);
}

/** What stands over a note and in the list. */
export interface NoteHead {
  kindKey: string;
  /** The language of a talk, which the line names. */
  talkLang: Lang | null;
  title: string;
  /** null: words of the reader or of the interface, in no known language. */
  titleLang: Lang | null;
}

export function noteHead(doc: Pick<NoteDocumentRow, 'kind' | 'title' | 'from' | 'to' | 'body'>): NoteHead {
  const { kind, title, from } = doc;
  if (kind !== 'tutor-note') {
    // A sentence note is titled with the sentence itself.
    return { kindKey: KIND_KEYS[kind], talkLang: null, title, titleLang: kind === 'sentence-notes' ? from : null };
  }
  const note = readTutorNote(doc);
  if (note === null) return { kindKey: 'tutor:page.kindAnswer', talkLang: null, title, titleLang: null };
  const { lang } = note.anchor;
  const suggestion = onlySuggestion(note);
  if (suggestion !== null) return { kindKey: 'tutor:page.kindBetter', talkLang: null, title: suggestion.better, titleLang: lang };
  const about = title === '' ? { title: firstLine(note), titleLang: note.talk === null ? null : lang } : { title, titleLang: titleLang(note, doc.to) };
  if (note.talk === null) return { kindKey: 'tutor:page.kindAnswer', talkLang: null, ...about };
  return { kindKey: 'tutor:page.kindTalk', talkLang: lang, ...about };
}

/** Without a question the row is titled with the thing itself, or with its name in the course, which is explained in 'to'. */
function titleLang({ question, anchor }: TutorNoteBody, to: Lang | null): Lang | null {
  if (question !== null) return null;
  switch (anchor.kind) {
    case 'word':
    case 'sentence':
    case 'miss':
      return anchor.lang;
    case 'rule':
    case 'scene':
    case 'week':
      return to;
    case 'free':
      return null;
  }
}

function firstLine({ blocks, talk }: TutorNoteBody): string {
  const text = talk?.lines[0]?.text ?? blocks[0]?.text ?? '';
  return unmarked(text.split('\n')[0] ?? '');
}

/** Copied from the old server tables, so written by a cloud model back then. */
export function isFromBeforeTheUpdate(id: string): boolean {
  return id.startsWith('legacy:');
}

export function noteDay(at: number, language: string): string {
  // The design writes "4 November". Plain "en" would give the American order.
  const locale = language === 'en' ? 'en-GB' : language;
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(at);
}
