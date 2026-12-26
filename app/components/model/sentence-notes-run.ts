/** What "Explain this sentence" does besides drawing. */
import type { SentenceNote, SentenceNotesBody } from '#app/lib/ai/contracts';
import { findPhrase } from '#app/lib/ai/features/find-phrase';
import type { MoreExamples } from '#app/lib/ai/features/more-examples';
import type { Concept } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';
import type { DocumentRow } from '#app/lib/store/ports';

/** The longest sentence the feature takes, as in features/explain-sentence.ts. */
export const MAX_EXPLAINED = 200;

export interface Examples {
  phrase: string;
  sentences: string[];
  unread: boolean;
}

export interface ExamplesDeps {
  more: MoreExamples;
  readConcepts: () => Promise<Concept[] | null>;
}

export interface ExamplesRequest {
  sentence: string;
  lang: Lang;
  translationLang: Lang;
  signal: AbortSignal;
}

/** null: no examples and no message, whatever the reason. */
export async function loadExamples(deps: ExamplesDeps, request: ExamplesRequest): Promise<Examples | null> {
  const { sentence, lang, translationLang, signal } = request;
  if ((await deps.more.open(lang)) === null) return null;
  const concepts = await deps.readConcepts();
  if (concepts === null) return null;
  const phrase = findPhrase({ concepts, sentence, lang, into: translationLang });
  if (phrase === null) return null;
  const answer = await deps.more.examples({ lang, phrase, own: sentence, signal });
  if (answer.state !== 'ok') return null;
  return { phrase: phrase.text, sentences: answer.value.map((note) => note.text), unread: answer.unread };
}

export interface KeptInput {
  id: string;
  at: number;
  entryId: string;
  sentence: string;
  lang: Lang;
  translation: string;
  translationLang: Lang;
  modelId: string;
  parts: SentenceNote[];
  examples: Examples | null;
}

export function keptRow(input: KeptInput): DocumentRow {
  const { sentence, lang, translation, translationLang, modelId, parts, examples } = input;
  const extra: SentenceNote[] = (examples?.sentences ?? []).map((text) => ({
    kind: 'example',
    words: [examples?.phrase ?? ''],
    text,
  }));
  const notes = [...parts, ...extra].map(({ kind, words, text }) => ({ kind, words: [...words], text }));
  const body = { sentence, lang, translation, translationLang, notes, modelId } satisfies SentenceNotesBody;
  return {
    id: input.id,
    kind: 'sentence-notes',
    at: input.at,
    title: sentence,
    from: lang,
    to: translationLang,
    body,
    entryId: input.entryId,
    model: modelId,
  };
}
