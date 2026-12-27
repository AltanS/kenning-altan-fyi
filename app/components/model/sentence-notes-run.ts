/** What "Explain this sentence" does besides drawing. */
import { readConcepts } from '#app/components/model/lexicon';
import type { SentenceNote, SentenceNotesBody } from '#app/lib/ai/contracts';
import { getPacks } from '#app/lib/ai/device';
import { findPhrase } from '#app/lib/ai/features/find-phrase';
import type { AiProblem } from '#app/lib/ai/model/port';
import type { ModelMark, Tutor, TutorAnchor, TutorAnswer } from '#app/lib/ai/tutor/contracts';
import type { Concept } from '#app/lib/dictionary/contracts';
import { readPackFile } from '#app/lib/packs/read';
import type { DocumentRow } from '#app/lib/store/ports';

/** The longest sentence the tutor matches part by part. */
export const MAX_EXPLAINED = 200;

export type SentenceAnchor = Extract<TutorAnchor, { kind: 'sentence' }>;

/** The parts of a kept note with the model that wrote them. Notes from before have no mark. */
export type MarkedNotesBody = SentenceNotesBody & { mark?: ModelMark };

export interface Examples {
  phrase: string;
  sentences: string[];
}

export type NotesState =
  | { phase: 'idle' }
  | { phase: 'reading' }
  /** No part passed, or a guard stopped the text. */
  | { phase: 'none' }
  | { phase: 'problem'; problem: AiProblem }
  /** 'examples' is null while they are written, and when there are none. */
  | { phase: 'shown'; parts: SentenceNote[]; mark: ModelMark; examples: Examples | null; isComplete: boolean };

export function partsState(answer: TutorAnswer<SentenceNote[]>): NotesState {
  switch (answer.state) {
    case 'ok':
      if (answer.value.length === 0) return { phase: 'none' };
      return { phase: 'shown', parts: answer.value, mark: answer.mark, examples: null, isComplete: false };
    case 'refused':
    case 'not-offered':
      return { phase: 'none' };
    case 'problem':
      return { phase: 'problem', problem: answer.problem };
    case 'no-model':
      return { phase: 'problem', problem: 'not-connected' };
  }
}

/** null while the word list is not on this device. */
export const conceptsHere = (): Promise<Concept[] | null> =>
  readConcepts({ packs: getPacks(), read: (url) => readPackFile(url) });

export interface ExamplesDeps {
  tutor: Pick<Tutor, 'moreExamples'>;
  concepts: () => Promise<Concept[] | null>;
}

/** null: no examples and no message, whatever the reason. The parts above them stand alone then. */
export async function loadExamples(
  { tutor, concepts }: ExamplesDeps,
  { anchor, signal }: { anchor: SentenceAnchor; signal: AbortSignal },
): Promise<Examples | null> {
  const list = await concepts();
  if (list === null) return null;
  const { text: sentence, lang, translationLang: into } = anchor;
  const phrase = findPhrase({ concepts: list, sentence, lang, into });
  if (phrase === null) return null;
  const answer = await tutor.moreExamples(anchor, { phrase: phrase.text, signal });
  if (answer.state !== 'ok' || answer.value.length === 0) return null;
  return { phrase: phrase.text, sentences: answer.value.map((note) => note.text) };
}

export interface KeptInput {
  id: string;
  at: number;
  anchor: SentenceAnchor;
  mark: ModelMark;
  parts: SentenceNote[];
  examples: Examples | null;
}

export function keptRow({ id, at, anchor, mark, parts, examples }: KeptInput): DocumentRow {
  const { text: sentence, lang, translation, translationLang, entryId } = anchor;
  const extra: SentenceNote[] = (examples?.sentences ?? []).map((text) => ({
    kind: 'example',
    words: [examples?.phrase ?? ''],
    text,
  }));
  const notes = [...parts, ...extra].map(({ kind, words, text }) => ({ kind, words: [...words], text }));
  const body = {
    sentence,
    lang,
    translation,
    translationLang,
    notes,
    modelId: mark.model,
    mark: { ...mark },
  } satisfies MarkedNotesBody;
  const row: DocumentRow = {
    id,
    kind: 'sentence-notes',
    at,
    title: sentence,
    from: lang,
    to: translationLang,
    body,
    model: mark.model,
  };
  if (entryId !== null) row.entryId = entryId;
  return row;
}
