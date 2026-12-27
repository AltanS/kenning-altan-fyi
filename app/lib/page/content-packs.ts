/**
 * The word list, the courses and the sentences of this device, read for the translate page.
 *
 * THE WORD LIST COMES WITHOUT A TAP. It is small, it is a plain file like the app itself, and the first visit
 * needs it: its example can be tapped before anything else is downloaded. Everything bigger waits for a tap.
 */
import { z } from 'zod';

import type { LexiconPack } from '#app/lib/dictionary/contracts';
import type { JsonValue } from '#app/lib/json';
import { LANGS, type Lang } from '#app/lib/lang';
import type { DevicePacks } from '#app/lib/packs/client';
import { readPackFile } from '#app/lib/packs/read';
import { reportError } from '#app/lib/report-error';
import type { BankSentence, PlannerDeps, TopicWord } from '#app/lib/tutor/today/ports';
import type { CoursePack } from '#app/lib/tutor/types';
import { conceptSchema, phraseSchema, sceneSchema, tagSchema, teacherNotesSchema, unitSchema } from '../../../content/schema';

const langSchema = z.enum(LANGS);

/** A concept that a newer pack writes in another way is left out, and the others still answer. */
const lexiconSchema = z.object({
  schema: z.literal(1),
  version: z.string(),
  concepts: z.array(z.json()),
  phrases: z.array(z.json()).default([]),
});
const looseConceptSchema = conceptSchema.strip();
const loosePhraseSchema = phraseSchema.strip();

const courseSchema = z.object({
  schema: z.literal(1),
  lang: langSchema,
  version: z.string(),
  units: z.array(unitSchema),
  tags: z.array(tagSchema),
  scenes: z.array(sceneSchema),
  teacherNotes: teacherNotesSchema.optional(),
});

const bankSchema = z.object({
  schema: z.literal(1),
  sentences: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      author: z.string(),
      concepts: z.array(z.string()),
      pairs: z.array(z.object({ lang: langSchema, id: z.string(), text: z.string(), author: z.string() })),
    }),
  ),
});

type Bank = z.infer<typeof bankSchema>;

export interface ContentPacks {
  lexiconPack: () => Promise<LexiconPack | null>;
  /** True while the word list downloads. `lexiconPack` can give up waiting before that ends. */
  isLexiconComing: () => boolean;
  course: (lang: Lang) => Promise<CoursePack | null>;
  /** What the planner of the practice strip asks. */
  planner: Pick<PlannerDeps, 'course' | 'topicWords' | 'lemmaOf' | 'bankSentences'>;
}

export interface ContentPacksDeps {
  packs: Pick<DevicePacks, 'installed' | 'download'>;
  isOnline: () => boolean;
  now: () => number;
  wait: (ms: number) => Promise<void>;
  readFile?: (url: string) => Promise<ArrayBuffer>;
}

/** A lookup does not wait longer than this for a word list that is still on its way. */
const PATIENCE_MS = 8000;
/** After a download that failed. A page that stays open must not ask the server at every tap. */
const ASK_AGAIN_MS = 60_000;

export function parseLexicon(file: JsonValue): LexiconPack {
  const { schema, version, concepts, phrases } = lexiconSchema.parse(file);
  return {
    schema,
    version,
    concepts: concepts.flatMap((raw) => {
      const concept = looseConceptSchema.safeParse(raw);
      return concept.success ? [concept.data] : [];
    }),
    phrases: phrases.flatMap((raw) => {
      const phrase = loosePhraseSchema.safeParse(raw);
      return phrase.success ? [phrase.data] : [];
    }),
  };
}

function bankSentence({ id, text, author, pairs }: Bank['sentences'][number]): BankSentence {
  const gloss: BankSentence['gloss'] = {};
  const credit: BankSentence['credit'] = { target: { id, author }, gloss: {} };
  for (const pair of pairs) {
    if (gloss[pair.lang] !== undefined) continue;
    gloss[pair.lang] = pair.text;
    credit.gloss[pair.lang] = { id: pair.id, author: pair.author };
  }
  return { id, target: text, gloss, credit };
}

/** Read once. A pack that is not here is asked for again, because it can arrive while the page is open. */
function keep<T>(id: string, read: () => Promise<T | null>): () => Promise<T | null> {
  let known: Promise<T | null> | null = null;
  return () => {
    known ??= read().then(
      (value) => {
        if (value === null) known = null;
        return value;
      },
      (cause: Error) => {
        known = null;
        reportError(cause, { operation: 'read-pack', pack: id });
        return null;
      },
    );
    return known;
  };
}

export function createContentPacks({
  packs,
  isOnline,
  now,
  wait,
  readFile = readPackFile,
}: ContentPacksDeps): ContentPacks {
  let arriving: Promise<void> | null = null;
  let failedAt = Number.NEGATIVE_INFINITY;

  async function readPack(id: string): Promise<JsonValue | null> {
    const [first] = (await packs.installed(id))?.files ?? [];
    if (first === undefined) return null;
    return z.json().parse(JSON.parse(new TextDecoder().decode(await readFile(first.url))));
  }

  async function fetchLexicon(): Promise<void> {
    try {
      await packs.download('lexicon');
    } catch (cause) {
      failedAt = now();
      reportError(cause, { operation: 'get-word-list' });
    } finally {
      arriving = null;
    }
  }

  async function lexiconPack(): Promise<LexiconPack | null> {
    const here = await readPack('lexicon');
    if (here !== null) return parseLexicon(here);
    if (arriving === null && (!isOnline() || now() - failedAt < ASK_AGAIN_MS)) return null;
    arriving ??= fetchLexicon();
    await Promise.race([arriving, wait(PATIENCE_MS)]);
    const arrived = await readPack('lexicon');
    return arrived === null ? null : parseLexicon(arrived);
  }

  const words = keep('lexicon', lexiconPack);
  const perLang = <T>(kind: string, read: (file: JsonValue) => T) => {
    const readers = {
      en: keep(`${kind}-en`, () => readLang('en')),
      de: keep(`${kind}-de`, () => readLang('de')),
      tr: keep(`${kind}-tr`, () => readLang('tr')),
      es: keep(`${kind}-es`, () => readLang('es')),
    } satisfies Record<Lang, () => Promise<T | null>>;
    async function readLang(lang: Lang): Promise<T | null> {
      const file = await readPack(`${kind}-${lang}`);
      return file === null ? null : read(file);
    }
    return (lang: Lang) => readers[lang]();
  };
  const course = perLang('course', (file): CoursePack => courseSchema.parse(file));
  const bank = perLang('sentences', (file): Bank => bankSchema.parse(file));

  async function topicWords(): Promise<TopicWord[]> {
    const concepts = (await words())?.concepts ?? [];
    return concepts.toSorted((a, b) => a.band - b.band).map(({ id, topic }) => ({ conceptId: id, topic }));
  }

  return {
    lexiconPack: words,
    isLexiconComing: () => arriving !== null,
    course,
    planner: {
      course,
      topicWords,
      lemmaOf: async (conceptId, lang) =>
        (await words())?.concepts.find((concept) => concept.id === conceptId)?.words[lang].lemma ?? null,
      bankSentences: async (lang, lemma) => {
        const concept = (await words())?.concepts.find((candidate) => candidate.words[lang].lemma === lemma);
        if (concept === undefined) return [];
        return ((await bank(lang))?.sentences ?? [])
          .filter((sentence) => sentence.concepts.includes(concept.id))
          .map(bankSentence);
      },
    },
  };
}
