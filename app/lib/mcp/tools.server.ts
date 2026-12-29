/**
 * Kenning Hosted Cloud MCP tools, resources, and prompts.
 *
 * Exposes Kenning's deterministic curriculum, dictionary, FSRS planner, answer
 * checker, roleplay goal checker, and own-course validator over MCP. Every
 * handler reads and writes through Sync v2 (`store.server.ts`) and never stores
 * raw learner utterances on the server.
 */
import { randomUUID } from 'node:crypto';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ErrorCode, McpError, type CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import {
  coursePackOf,
  unitsOf,
  withOwnCourses,
  type LanguageContent,
} from '#app/components/practice/content/language-content';
import { wordTask } from '#app/components/practice/session/word-view';
import { TOPICS, topicById } from '#app/components/practice/vocab/topics';
import type { TutorNoteBody } from '#app/lib/ai/tutor/contracts';
import type { Concept } from '#app/lib/dictionary/contracts';
import { listKey } from '#app/lib/dictionary/lexicon';
import { createLookUpWord } from '#app/lib/dictionary/lookup';
import { jsonValueSchema, type JsonObject, type JsonValue } from '#app/lib/json';
import { EXPLAIN_LANGS, isLang, LANGS, plain, type ExplainLang, type Lang } from '#app/lib/lang';
import { createComponentLogger } from '#app/lib/logger';
import type { ServerPackRegistry } from '#app/lib/mcp/packs.server';
import { hasScope, type McpScope } from '#app/lib/mcp/scopes';
import {
  appendReviewEvents,
  loadUserSnapshot,
  upsertMutableRow,
  type AppendReviewEventsResult,
  type UpsertMutableRowResult,
  type UserSnapshot,
} from '#app/lib/mcp/store.server';
import { appendAuditLog, type ResolvedBearerToken } from '#app/lib/mcp/tokens.server';
import { doubtsOf, faultSteps, fullSentence, toExercise } from '#app/lib/own-course/check';
import { courseRowId, courseRowRefusal, type CourseOrigin } from '#app/lib/own-course/course-row';
import type { ItemDraft } from '#app/lib/own-course/draft';
import {
  LEVELS,
  OWN_COURSE_BYTES,
  OWN_COURSE_KIND,
  ownCourseSchema,
  type OwnCourse,
  type OwnItem,
} from '#app/lib/own-course/format';
import { toUnit } from '#app/lib/own-course/to-unit';
import type { CourseCard, PublicCourse } from '#app/lib/shared-courses/contract';
import {
  learnerItemId,
  type DocumentRow,
  type LearnerItem,
  type RowCollection,
  type Rows,
} from '#app/lib/store/ports';
import { readAnswer } from '#app/lib/tutor/check/check-item';
import { checkRecall } from '#app/lib/tutor/check/check-recall';
import { expand } from '#app/lib/tutor/check/expand';
import { normalise, toKnownForms } from '#app/lib/tutor/check/normalise';
import { phraseOccurs } from '#app/lib/tutor/check/phrase';
import { buildFeedback } from '#app/lib/tutor/feedback/build-feedback';
import { activeLangOf } from '#app/lib/tutor/own-words/active-lang';
import { gapFromContext } from '#app/lib/tutor/own-words/context-gap';
import { glossLangOf } from '#app/lib/tutor/own-words/gloss-lang';
import { candidateKeys } from '#app/lib/tutor/own-words/recall-items';
import { costOf } from '#app/lib/tutor/plan/budget';
import { langOfKey, unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import { seededFrom, shuffled } from '#app/lib/tutor/plan/random';
import { liveEvents } from '#app/lib/tutor/schedule/fold';
import { rateAnswer } from '#app/lib/tutor/schedule/rate';
import { createPlanner } from '#app/lib/tutor/today/create-planner';
import {
  cardKindOf,
  conceptKey,
  learningDay,
  OWN_SENTENCES,
  SAFE_STABILITY_DAYS,
  skillKey,
  wordKey,
  type AnswerEvent,
  type Card,
  type CheckContext,
  type CheckResult,
  type CoursePack,
  type Direction,
  type ErrorTag,
  type ExerciseItem,
  type Rating,
  type RecallKey,
  type ReviewEvent,
  type StepReason,
  type TeacherNotesMap,
  type TranslateItem,
  type Unit,
} from '#app/lib/tutor/types';
import { listPublicCourses, readPublicCourse } from '#app/models/shared-courses.server';
import type { Database } from '#drizzle/database';
import type { McpAuditOutcome } from '#drizzle/schema';

const log = createComponentLogger('McpTools');

const langSchema = z.enum(LANGS);
const explainLangSchema = z.enum(EXPLAIN_LANGS);
const levelSchema = z.enum(LEVELS);
const bothSchema = z.object({ en: z.string(), de: z.string() });
const glossMapSchema = z.object({
  en: z.string().optional(),
  de: z.string().optional(),
  tr: z.string().optional(),
  es: z.string().optional(),
});
const jsonObjectInputSchema = z.record(z.string(), jsonValueSchema);

export interface McpContext {
  mode: 'authenticated' | 'public';
  auth: ResolvedBearerToken | null;
  packs: ServerPackRegistry;
  db: Database | null;
  now: () => number;
  buildTime: number;
  /** Optional overrides for unit testing without Postgres. */
  loadSnapshot?: (userId: number, now: number) => Promise<UserSnapshot>;
  appendReviews?: (input: {
    userId: number;
    deviceId: string;
    events: readonly ReviewEvent[];
    now?: number;
  }) => Promise<AppendReviewEventsResult>;
  upsertRow?: <C extends RowCollection>(input: {
    userId: number;
    deviceId: string;
    collection: C;
    row: Rows[C];
    now?: number;
  }) => Promise<UpsertMutableRowResult>;
  listPublicCourses?: (query: {
    lang?: Lang;
    level?: OwnCourse['level'];
    explainIn?: ExplainLang;
  }) => Promise<CourseCard[]>;
  getPublicCourse?: (courseId: string) => Promise<PublicCourse | null>;
  audit?: (input: {
    userId: number;
    tokenId: string;
    toolName: string;
    outcome: McpAuditOutcome;
  }) => Promise<void>;
}

/** Controlled domain failure returned cleanly as an MCP tool error without stack traces. */
class ToolFailure extends Error {
  readonly outcome: McpAuditOutcome;

  constructor(message: string, outcome: McpAuditOutcome = 'error') {
    super(message);
    this.outcome = outcome;
  }
}

///////////////////////////////////////////////////////////////////////////////
// Context Dependency Helpers
///////////////////////////////////////////////////////////////////////////////

function requireAuth(ctx: McpContext): ResolvedBearerToken {
  if (ctx.auth === null) {
    throw new ToolFailure('Authentication is required for this operation', 'denied');
  }
  return ctx.auth;
}

async function snapshotFor(ctx: McpContext, userId: number): Promise<UserSnapshot> {
  if (ctx.loadSnapshot !== undefined) {
    return ctx.loadSnapshot(userId, ctx.now());
  }
  if (ctx.db === null) {
    throw new Error('Database is not configured for MCP snapshot loading');
  }
  return loadUserSnapshot(ctx.db, userId, ctx.now());
}

async function appendReviewsFor(
  ctx: McpContext,
  input: { userId: number; deviceId: string; events: readonly ReviewEvent[]; now?: number },
): Promise<AppendReviewEventsResult> {
  if (ctx.appendReviews !== undefined) {
    return ctx.appendReviews(input);
  }
  if (ctx.db === null) {
    throw new Error('Database is not configured for MCP review writes');
  }
  return appendReviewEvents(ctx.db, input);
}

async function upsertRowFor<C extends RowCollection>(
  ctx: McpContext,
  input: { userId: number; deviceId: string; collection: C; row: Rows[C]; now?: number },
): Promise<UpsertMutableRowResult> {
  if (ctx.upsertRow !== undefined) {
    return ctx.upsertRow(input);
  }
  if (ctx.db === null) {
    throw new Error('Database is not configured for MCP row writes');
  }
  return upsertMutableRow(ctx.db, input);
}

async function listPublicCoursesFor(
  ctx: McpContext,
  query: { lang?: Lang; level?: OwnCourse['level']; explainIn?: ExplainLang },
): Promise<CourseCard[]> {
  if (ctx.listPublicCourses !== undefined) {
    return ctx.listPublicCourses(query);
  }
  if (ctx.db === null) return [];
  const list = await listPublicCourses(ctx.db, { ...query, page: 1 });
  return list.courses;
}

async function getPublicCourseFor(ctx: McpContext, courseId: string): Promise<PublicCourse | null> {
  if (ctx.getPublicCourse !== undefined) {
    return ctx.getPublicCourse(courseId);
  }
  if (ctx.db === null) return null;
  return readPublicCourse(ctx.db, courseId);
}

async function auditFor(
  ctx: McpContext,
  input: { userId: number; tokenId: string; toolName: string; outcome: McpAuditOutcome },
): Promise<void> {
  if (ctx.audit !== undefined) {
    await ctx.audit(input);
    return;
  }
  if (ctx.db !== null) {
    await appendAuditLog(ctx.db, input);
  }
}

function okToolResult<T extends JsonObject>(data: T): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

function errorToolResult(message: string): CallToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: message }],
  };
}

function defaultGlossLang(lang: Lang): Lang {
  return lang === 'en' ? 'de' : 'en';
}

function singleTemplateVar(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function toJsonObject(value: JsonValue): JsonObject {
  const parsed = jsonObjectInputSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  return {};
}

function buildMcpNoteMark(auth: ResolvedBearerToken): TutorNoteBody['blocks'][number] & { kind: 'model' } extends {
  mark: infer Mark;
}
  ? Mark
  : never {
  return {
    model: auth.label,
    name: 'MCP',
    maker: null,
    provider: 'custom',
    place: 'cloud',
    family: 'mcp',
    cls: 'capable',
    standing: 'untested',
  };
}

function toModelNoteBody(input: {
  anchor: TutorNoteBody['anchor'];
  question: string | null;
  text: string;
  auth: ResolvedBearerToken;
}): JsonObject {
  const note: TutorNoteBody = {
    schema: 1,
    anchor: input.anchor,
    question: input.question,
    blocks: [
      {
        kind: 'model',
        text: input.text,
        mark: buildMcpNoteMark(input.auth),
      },
    ],
    talk: null,
  };
  return toJsonObject(jsonValueSchema.parse(JSON.parse(JSON.stringify(note))));
}

function firstExpandedOption(pattern: string, lang: Lang): string {
  return expand(pattern, lang)[0] ?? pattern;
}

function exercisePromptText(item: ExerciseItem, glossLang: Lang, explainIn: ExplainLang): string {
  const direct = item.gloss[glossLang] ?? item.gloss[explainIn] ?? Object.values(item.gloss)[0] ?? '';
  if (direct !== '') return direct;
  if (item.type === 'form') return `Form ${item.slot} of ${item.lemma}`;
  return 'Complete the exercise';
}

function formatExercisePrompt({
  item,
  itemKey,
  lang,
  glossLang,
  explainIn,
  seed,
}: {
  item: ExerciseItem;
  itemKey: string;
  lang: Lang;
  glossLang: Lang;
  explainIn: ExplainLang;
  seed: string;
}) {
  const random = seededFrom(`${seed}:${item.id}`);
  const options =
    item.type === 'choose'
      ? shuffled(
          [
            firstExpandedOption(item.accepted[0], lang),
            ...item.wrong.map((entry) => firstExpandedOption(entry.answer, lang)),
          ],
          random,
        )
      : null;
  const chips = item.type === 'order' ? shuffled(item.tokens, random) : null;
  return {
    id: item.id,
    itemKey,
    type: item.type,
    prompt: exercisePromptText(item, glossLang, explainIn),
    sentence: item.type === 'gap' || item.type === 'choose' ? item.sentence : null,
    cue: item.type === 'gap' || item.type === 'choose' ? (item.cue ?? null) : null,
    lemma: item.type === 'form' ? item.lemma : null,
    slot: item.type === 'form' ? item.slot : null,
    options,
    chips,
    situation: item.situation?.[explainIn] ?? null,
    before:
      item.before === undefined
        ? null
        : { who: item.before.who, text: item.before.text, meaning: item.before.meaning[explainIn] },
    answerCount: item.accepted.length,
  };
}

function formatUnitRule(unit: Unit, explainIn: ExplainLang, voiceMode: boolean) {
  const contrast: z.output<typeof glossMapSchema> = {};
  for (const code of LANGS) {
    const text = unit.rule.contrast[code];
    if (text !== undefined) contrast[code] = text[explainIn];
  }
  return {
    short: unit.rule.short[explainIn],
    body: unit.rule.body[explainIn],
    examples: unit.rule.examples.map((example) => ({
      target: plain(example.target),
      marked: example.target,
      gloss: recordOfGloss(example.gloss),
    })),
    contrast,
    mix:
      unit.rule.mix === undefined
        ? null
        : unit.rule.mix.map((side) => ({
            target: plain(side.target),
            marked: side.target,
            gloss: recordOfGloss(side.gloss),
            says: side.says[explainIn],
          })),
    table:
      voiceMode || unit.rule.table === undefined
        ? null
        : {
            head: unit.rule.table.head.map((header) => header[explainIn]),
            rows: unit.rule.table.rows.map((row) => row.map((cell) => plain(cell))),
          },
  };
}

function recordOfGloss(gloss: Partial<Record<Lang, string>>): z.output<typeof glossMapSchema> {
  const out: z.output<typeof glossMapSchema> = {};
  for (const code of LANGS) {
    const text = gloss[code];
    if (text !== undefined) out[code] = text;
  }
  return out;
}

function unitTagsFor(unit: Unit, tagsMap: ReadonlyMap<string, ErrorTag>, explainIn: ExplainLang) {
  return unit.tags.flatMap((tagId) => {
    const found = tagsMap.get(tagId);
    return found === undefined ? [] : [{ id: found.id, say: found.say[explainIn] }];
  });
}

function unitTeacherNote(teacherNotes: TeacherNotesMap | undefined, unitId: string, explainIn: ExplainLang): string | null {
  return teacherNotes?.[`unit:${unitId}`]?.[explainIn] ?? null;
}

function wordTeacherNote(
  teacherNotes: TeacherNotesMap | undefined,
  conceptId: string,
  explainIn: ExplainLang,
): string | null {
  return teacherNotes?.[`word:${conceptId}`]?.[explainIn] ?? null;
}

function contrastForSource(unit: Unit | null, sourceLang: Lang, explainIn: ExplainLang): string | null {
  if (unit === null) return null;
  return unit.rule.contrast[sourceLang]?.[explainIn] ?? unit.rule.contrast[explainIn]?.[explainIn] ?? null;
}

function formatStepReason(reason: StepReason | null, fallback: string): string {
  if (reason === null) return fallback;
  switch (reason.kind) {
    case 'due':
      return 'due';
    case 'missed':
      return `missed on day ${reason.day}`;
    case 'origin':
      return reason.origin.kind === 'topic'
        ? `topic:${reason.origin.topic}`
        : reason.origin.kind === 'course'
          ? `course:${reason.origin.unitId}`
          : reason.origin.kind;
    case 'rule':
      return reason.isNew ? `new-rule:${reason.unitId}` : `rule:${reason.unitId}`;
    case 'weak-spot':
      return `weak-spot:${reason.unitId}`;
    case 'make':
      return `production:${reason.from}`;
  }
}

function spokenHintForStep(kind: 'exercise' | 'word-recall' | 'word-meet' | 'rule', type: string): string {
  if (kind === 'rule') return 'Explain this rule in 1 or 2 short spoken sentences and give one example before asking.';
  if (kind === 'word-meet') return 'Introduce the word and its meaning briefly, then move to the next turn.';
  if (type === 'choose') return 'Read the sentence with a pause for the blank, then read the options clearly.';
  if (type === 'order') return 'Say the jumbled words clearly and ask the learner to put them into a sentence.';
  if (type === 'flip') return 'Say the target-language word and ask the learner what it means.';
  if (type === 'recall') return 'Give the meaning and wait for the learner to say the target-language word.';
  return 'Prompt briefly in 1 sentence, wait for the learner to speak, and grade via lesson_submit.';
}

function toOwnItemDraft(item: OwnItem): ItemDraft {
  if (item.type !== 'choose') return item;
  const [answer = ''] = item.answers;
  const { type, sentence, hint, before, situation, meaning, wrong, other, why } = item;
  return { type, sentence, hint, before, situation, meaning, wrong, other, why, answer };
}

async function validateOwnCoursePayload(rawCourse: JsonObject): Promise<{
  valid: boolean;
  bytes: number;
  parsed: OwnCourse | null;
  schemaErrors: { path: string; message: string }[];
  faults: { partId: string; itemId: string; message: string }[];
  doubts: { partId: string; itemId: string; message: string }[];
  summary: { parts: number; totalExercises: number; words: number } | null;
}> {
  const bytes = Buffer.byteLength(JSON.stringify(rawCourse), 'utf8');
  const schemaResult = ownCourseSchema.safeParse(rawCourse);
  const schemaErrors = schemaResult.success
    ? []
    : schemaResult.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
      }));
  const faults: { partId: string; itemId: string; message: string }[] = [];
  const doubts: { partId: string; itemId: string; message: string }[] = [];

  if (bytes > OWN_COURSE_BYTES) {
    faults.push({
      partId: '',
      itemId: '',
      message: `Course JSON is ${bytes} bytes, exceeding the ${OWN_COURSE_BYTES} byte limit.`,
    });
  }

  if (!schemaResult.success) {
    return { valid: false, bytes, parsed: null, schemaErrors, faults, doubts, summary: null };
  }

  const course = schemaResult.data;
  let totalExercises = 0;
  let totalWords = 0;
  let stepsRun = 0;

  for (const part of course.parts) {
    totalWords += part.words.length;
    const mistakeIds = part.mistakes.map((mistake) => mistake.id);
    const taken = new Set<string>(
      part.rule.examples.map((example) => normalise(plain(example.target), course.lang)),
    );

    for (const item of part.items) {
      totalExercises += 1;
      const draft = toOwnItemDraft(item);
      const exercise = toExercise({ id: item.id, item: draft, explainIn: course.explainIn });
      const steps = faultSteps({ exercise, lang: course.lang, mistakes: mistakeIds });
      let step = steps.next();
      while (step.done !== true) {
        stepsRun += 1;
        if (stepsRun % 4 === 0) {
          await new Promise<void>((resolve) => {
            setImmediate(resolve);
          });
        }
        step = steps.next();
      }
      for (const message of step.value) {
        faults.push({ partId: part.id, itemId: item.id, message });
      }
      for (const message of doubtsOf({ item: draft, lang: course.lang, taken })) {
        doubts.push({ partId: part.id, itemId: item.id, message });
      }
      taken.add(fullSentence(draft, course.lang));
    }
  }

  return {
    valid: schemaErrors.length === 0 && faults.length === 0 && bytes <= OWN_COURSE_BYTES,
    bytes,
    parsed: course,
    schemaErrors,
    faults,
    doubts,
    summary: { parts: course.parts.length, totalExercises, words: totalWords },
  };
}

function unescapeKeyPart(part: string): string {
  return part.replaceAll('%3A', ':').replaceAll('%25', '%');
}

interface ParsedWordKey {
  kind: 'concept' | 'word';
  lang: Lang;
  direction: Direction;
  conceptId: string | null;
  lemma: string | null;
  glossLang: Lang | null;
}

function parseWordItemKey(itemKey: string): ParsedWordKey | null {
  const parts = itemKey.split(':');
  if (parts[0] === 'c' && parts.length === 4) {
    const [, conceptId = '', langCode = '', dir = ''] = parts;
    if (!isLang(langCode) || (dir !== 'r' && dir !== 'p') || conceptId === '') return null;
    return { kind: 'concept', lang: langCode, direction: dir, conceptId, lemma: null, glossLang: null };
  }
  if (parts[0] === 'w' && parts.length === 5) {
    const [, langCode = '', rawLemma = '', glossCode = '', dir = ''] = parts;
    if (!isLang(langCode) || !isLang(glossCode) || (dir !== 'r' && dir !== 'p') || rawLemma === '') return null;
    return {
      kind: 'word',
      lang: langCode,
      direction: dir,
      conceptId: null,
      lemma: unescapeKeyPart(rawLemma),
      glossLang: glossCode,
    };
  }
  return null;
}

interface ResolvedLanguageContext {
  content: LanguageContent | null;
  units: readonly Unit[];
  tags: ReadonlyMap<string, ErrorTag>;
  knownForms: ReadonlySet<string>;
}

function withSnapshotOwnCourses(
  baseContent: LanguageContent | null,
  snapshot: UserSnapshot,
  lang: Lang,
): ResolvedLanguageContext {
  const ownParts = snapshot.ownPartsFor(lang);
  if (baseContent !== null) {
    const ownCoursesMap = new Map(
      snapshot.ownCourses(lang).map(({ course, row }) => [
        course.id,
        { course, origin: { from: 'made' } satisfies CourseOrigin, addedAt: row.at },
      ]),
    );
    const merged = withOwnCourses(baseContent, {
      units: ownParts.units,
      tags: ownParts.tags,
      courses: ownCoursesMap,
    });
    return {
      content: merged,
      units: unitsOf(merged),
      tags: merged.tags,
      knownForms: merged.knownForms,
    };
  }
  const ownForms = ownParts.units.flatMap((unit) =>
    unit.items.flatMap((item) => item.accepted.flatMap((pattern) => expand(pattern, lang))),
  );
  return {
    content: null,
    units: ownParts.units,
    tags: new Map(ownParts.tags.map((tag) => [tag.id, tag] as const)),
    knownForms: toKnownForms(ownForms, lang),
  };
}

function buildRecallKeyForWord({
  parsedKey,
  snapshot,
  content,
  glossLang,
}: {
  parsedKey: ParsedWordKey;
  snapshot: UserSnapshot;
  content: LanguageContent | null;
  glossLang: Lang;
}): { key: RecallKey; targetLang: Lang; lemma: string } | null {
  const targetLang = parsedKey.direction === 'r' ? (parsedKey.glossLang ?? glossLang) : parsedKey.lang;
  const matchingRow =
    snapshot.items.find(
      (row) => row.lang === parsedKey.lang && candidateKeys(row).some((candidate) => candidate.startsWith(`${parsedKey.kind === 'concept' ? `c:${parsedKey.conceptId}:` : `w:${parsedKey.lang}:`}`)),
    ) ??
    snapshot.items.find(
      (row) =>
        row.lang === parsedKey.lang &&
        ((parsedKey.conceptId !== null && row.conceptId === parsedKey.conceptId) ||
          (parsedKey.lemma !== null && row.lemma === parsedKey.lemma)),
    ) ??
    null;

  if (parsedKey.kind === 'concept' && parsedKey.conceptId !== null) {
    const concept = content?.conceptOf(parsedKey.conceptId) ?? null;
    if (concept !== null) {
      if (parsedKey.direction === 'r') {
        const glossWord = concept.words[targetLang];
        return {
          lemma: concept.words[parsedKey.lang].lemma,
          targetLang,
          key: {
            lemma: glossWord.lemma,
            gender: null,
            article: null,
            also: glossWord.also ?? [],
            near: [],
          },
        };
      }
      const word = concept.words[parsedKey.lang];
      const facts = content !== null ? content.factsOf(word) : { gender: null, article: null, also: [], near: [] };
      return {
        lemma: word.lemma,
        targetLang,
        key: { lemma: word.lemma, ...facts },
      };
    }
  }

  if (matchingRow !== null) {
    if (parsedKey.direction === 'r') {
      if (matchingRow.gloss.trim() === '') return null;
      const parts = matchingRow.gloss
        .split(/[,;/]/u)
        .map((entry) => entry.trim())
        .filter((entry) => entry !== '');
      const [first = matchingRow.gloss.trim(), ...rest] = parts;
      return {
        lemma: matchingRow.lemma,
        targetLang: matchingRow.glossLang,
        key: { lemma: first, gender: null, article: null, also: rest, near: [] },
      };
    }
    const listWord = content?.wordOf(matchingRow.lemma) ?? null;
    const facts =
      listWord !== null && content !== null
        ? content.factsOf(listWord)
        : { gender: null, article: null, also: [], near: [] };
    return {
      lemma: matchingRow.lemma,
      targetLang,
      key: { lemma: matchingRow.lemma, ...facts },
    };
  }

  if (parsedKey.lemma !== null && parsedKey.direction === 'p') {
    const listWord = content?.wordOf(parsedKey.lemma) ?? null;
    const facts =
      listWord !== null && content !== null
        ? content.factsOf(listWord)
        : { gender: null, article: null, also: [], near: [] };
    return {
      lemma: parsedKey.lemma,
      targetLang,
      key: { lemma: parsedKey.lemma, ...facts },
    };
  }

  return null;
}

async function resolveBankOrOwnExercise({
  exerciseId,
  itemKey,
  lang,
  glossLang,
  snapshot,
  packs,
}: {
  exerciseId: string;
  itemKey: string;
  lang: Lang;
  glossLang: Lang;
  snapshot: UserSnapshot;
  packs: ServerPackRegistry;
}): Promise<ExerciseItem | null> {
  if (exerciseId.startsWith('own:')) {
    const itemId = exerciseId.slice(4);
    const row = snapshot.items.find((candidate) => candidate.id === itemId && candidate.lang === lang);
    if (row === undefined) return null;
    const gap = gapFromContext(row);
    if (gap !== null && gap.id === exerciseId) return gap;
    if (row.context !== null && row.context.trim() !== '') {
      const gloss: TranslateItem['gloss'] = {};
      if (row.contextGloss !== null) gloss[row.glossLang] = row.contextGloss;
      return {
        type: 'translate',
        id: exerciseId,
        gloss,
        accepted: [row.context],
        wrong: [],
      };
    }
    return null;
  }

  if (exerciseId.startsWith('bank:')) {
    const sentenceId = exerciseId.slice(5);
    const pack = await packs.getSentencePack(lang);
    const row = pack?.sentences.find((sentence) => sentence.id === sentenceId);
    if (row === undefined) return null;
    const gloss: TranslateItem['gloss'] = {};
    for (const pair of row.pairs) {
      if (gloss[pair.lang] === undefined) gloss[pair.lang] = pair.text;
    }
    if (gloss[glossLang] === undefined && row.pairs[0] !== undefined) {
      gloss[row.pairs[0].lang] = row.pairs[0].text;
    }
    return {
      type: 'translate',
      id: exerciseId,
      gloss,
      accepted: [row.text],
      wrong: [],
    };
  }

  // Fallback for an exercise belonging to an own or built-in unit even if itemKey is not a skill key.
  void itemKey;
  return null;
}

function matchLexiconConcept(
  concepts: readonly { concept: Concept; word: Concept['words'][Lang]; headword: string }[],
  gloss: string,
  glossLang: Lang,
): { concept: Concept; word: Concept['words'][Lang]; headword: string } | null {
  if (concepts.length === 0) return null;
  const targetGloss = listKey(gloss, glossLang);
  if (targetGloss !== '') {
    const exactGloss = concepts.find(({ concept }) => {
      const entry = concept.words[glossLang];
      return [entry.lemma, ...(entry.also ?? [])].some((word) => listKey(word, glossLang) === targetGloss);
    });
    if (exactGloss !== undefined) return exactGloss;
  }
  return concepts[0] ?? null;
}

function assertRowPushSucceeded(result: UpsertMutableRowResult, label: string): number | null {
  if (result.outcome.state === 'account-full') {
    throw new ToolFailure(`Could not save ${label}: sync account storage limit reached`, 'error');
  }
  if (result.outcome.state !== 'applied') {
    throw new ToolFailure(`Could not save ${label}: sync state changed, please retry`, 'error');
  }
  if (result.rejected.length > 0) {
    throw new ToolFailure(`Could not save ${label}: ${result.rejected[0]?.reason ?? 'row rejected'}`, 'error');
  }
  return result.outcome.after;
}

///////////////////////////////////////////////////////////////////////////////
// Shared Tool Registration Wrapper
///////////////////////////////////////////////////////////////////////////////

async function runScopedTool<Input, Output>(
  ctx: McpContext,
  spec: {
    name: string;
    requiredScope: McpScope;
    outputSchema: z.ZodType<Output>;
  },
  input: Input,
  handler: (input: Input) => Promise<Output>,
): Promise<CallToolResult> {
  if (ctx.mode === 'authenticated') {
    if (ctx.auth === null || !hasScope(ctx.auth.scopes, spec.requiredScope)) {
      if (ctx.auth !== null) {
        await auditFor(ctx, {
          userId: ctx.auth.userId,
          tokenId: ctx.auth.tokenId,
          toolName: spec.name,
          outcome: 'denied',
        });
      }
      return errorToolResult(`Missing required scope: ${spec.requiredScope}`);
    }
  }

  try {
    const result = await handler(input);
    const validated = spec.outputSchema.parse(result);
    const serialized = jsonObjectInputSchema.parse(JSON.parse(JSON.stringify(validated)));
    if (ctx.mode === 'authenticated' && ctx.auth !== null) {
      await auditFor(ctx, {
        userId: ctx.auth.userId,
        tokenId: ctx.auth.tokenId,
        toolName: spec.name,
        outcome: 'ok',
      });
    }
    return okToolResult(serialized);
  } catch (cause) {
    if (cause instanceof ToolFailure) {
      if (ctx.mode === 'authenticated' && ctx.auth !== null) {
        await auditFor(ctx, {
          userId: ctx.auth.userId,
          tokenId: ctx.auth.tokenId,
          toolName: spec.name,
          outcome: cause.outcome,
        });
      }
      return errorToolResult(cause.message);
    }
    log.error('MCP tool execution failed', {
      toolName: spec.name,
      reason: cause instanceof Error ? cause.message : String(cause),
    });
    if (ctx.mode === 'authenticated' && ctx.auth !== null) {
      await auditFor(ctx, {
        userId: ctx.auth.userId,
        tokenId: ctx.auth.tokenId,
        toolName: spec.name,
        outcome: 'error',
      });
    }
    return errorToolResult(`Tool ${spec.name} failed unexpectedly`);
  }
}

///////////////////////////////////////////////////////////////////////////////
// Tool Schemas
///////////////////////////////////////////////////////////////////////////////

const curriculumListInput = z.object({
  lang: langSchema.optional(),
  includeShared: z.boolean().default(true),
  includeOwn: z.boolean().default(true),
});

const curriculumListOutput = z.object({
  availableLanguages: z.array(langSchema),
  units: z.array(
    z.object({
      id: z.string(),
      lang: langSchema,
      order: z.number(),
      level: levelSchema,
      title: bothSchema,
      goal: bothSchema,
      shortRule: bothSchema,
      exerciseCount: z.number(),
    }),
  ),
  topics: z.array(z.object({ id: z.string(), conceptCount: z.number() })),
  scenes: z.array(
    z.object({
      id: z.string(),
      lang: langSchema,
      level: z.enum(['A1', 'A2']),
      title: bothSchema,
      setting: bothSchema,
      hasTalk: z.boolean(),
    }),
  ),
  sharedCourses: z.array(
    z.object({
      id: z.string(),
      version: z.number(),
      lang: langSchema,
      level: levelSchema,
      explainIn: explainLangSchema,
      title: z.string(),
      goal: z.string(),
      parts: z.number(),
      exercises: z.number(),
      sharedBy: z.string().nullable(),
      readBy: z.string().nullable(),
      rough: z.boolean(),
      day: z.string(),
    }),
  ),
  ownCourses: z.array(
    z.object({
      id: z.string(),
      version: z.number(),
      lang: langSchema,
      level: levelSchema,
      explainIn: explainLangSchema,
      title: z.string(),
      goal: z.string(),
      parts: z.number(),
      exercises: z.number(),
    }),
  ),
});

const exercisePromptOutput = z.object({
  id: z.string(),
  itemKey: z.string(),
  type: z.enum(['gap', 'choose', 'order', 'form', 'translate']),
  prompt: z.string(),
  sentence: z.string().nullable(),
  cue: z.string().nullable(),
  lemma: z.string().nullable(),
  slot: z.string().nullable(),
  options: z.array(z.string()).nullable(),
  chips: z.array(z.string()).nullable(),
  situation: z.string().nullable(),
  before: z.object({ who: z.string(), text: z.string(), meaning: z.string() }).nullable(),
  answerCount: z.number(),
});

const ruleOutput = z.object({
  short: z.string(),
  body: z.string(),
  examples: z.array(z.object({ target: z.string(), marked: z.string(), gloss: glossMapSchema })),
  contrast: glossMapSchema,
  mix: z
    .array(z.object({ target: z.string(), marked: z.string(), gloss: glossMapSchema, says: z.string() }))
    .nullable(),
  table: z.object({ head: z.array(z.string()), rows: z.array(z.array(z.string())) }).nullable(),
});

const courseGetInput = z.object({
  kind: z.enum(['unit', 'own', 'shared']),
  lang: langSchema.optional(),
  id: z.string().min(1).max(120),
  explainIn: explainLangSchema.optional(),
  includeExercises: z.boolean().default(true),
  voiceMode: z.boolean().default(false),
});

const courseGetPartOutput = z.object({
  id: z.string(),
  order: z.number(),
  title: z.string(),
  goal: z.string(),
  rule: ruleOutput,
  teacherNote: z.string().nullable(),
  tags: z.array(z.object({ id: z.string(), say: z.string() })),
  words: z.array(z.object({ word: z.string(), meaning: z.string() })),
  exercises: z.array(exercisePromptOutput),
});

const courseGetOutput = z.object({
  kind: z.enum(['unit', 'own', 'shared']),
  id: z.string(),
  lang: langSchema,
  level: levelSchema,
  explainIn: explainLangSchema,
  title: z.string(),
  goal: z.string(),
  version: z.number().nullable(),
  rule: ruleOutput.nullable(),
  teacherNote: z.string().nullable(),
  tags: z.array(z.object({ id: z.string(), say: z.string() })),
  exercises: z.array(exercisePromptOutput),
  parts: z.array(courseGetPartOutput),
  sharedMeta: z
    .object({
      sharedBy: z.string().nullable(),
      readBy: z.string().nullable(),
      rough: z.boolean(),
      day: z.string(),
      licence: z.string(),
    })
    .nullable(),
});

const dictionaryLookupInput = z.object({
  query: z.string().min(1).max(120),
  lang: langSchema,
  glossLang: langSchema.optional(),
});

const dictionaryLookupOutput = z.object({
  query: z.string(),
  lang: langSchema,
  glossLang: langSchema,
  found: z.boolean(),
  entries: z.array(
    z.object({
      lemma: z.string(),
      pos: z.string(),
      article: z.string().nullable(),
      plural: z.string().nullable(),
      senses: z.array(
        z.object({
          conceptId: z.string(),
          gloss: z.string(),
          hint: z.string().nullable(),
          example: z.object({ target: z.string(), gloss: z.string() }).nullable(),
          notes: z.array(z.object({ lang: langSchema, text: z.string() })),
          teacherNote: z.object({ en: z.string().nullable(), de: z.string().nullable() }).nullable(),
        }),
      ),
    }),
  ),
  forms: z.array(
    z.object({
      lemma: z.string(),
      slot: z.string(),
      parts: z.array(z.object({ text: z.string(), inked: z.boolean() })),
      unitId: z.string().nullable(),
    }),
  ),
  phrase: z
    .object({
      id: z.string(),
      topic: z.string(),
      texts: z.array(z.object({ text: z.string(), register: z.string().nullable() })),
      glossTexts: z.array(z.object({ text: z.string(), register: z.string().nullable() })),
    })
    .nullable(),
  triggeredUnits: z.array(
    z.object({
      unitId: z.string(),
      title: bothSchema,
      shortRule: bothSchema,
    }),
  ),
});

const learnerOverviewInput = z.object({
  lang: langSchema.optional(),
  timezoneOffsetMinutes: z.number().int().min(-720).max(840).optional(),
});

const learnerOverviewOutput = z.object({
  today: z.number(),
  activeLang: langSchema.nullable(),
  explainIn: explainLangSchema,
  glossLang: langSchema.nullable(),
  dueWordCount: z.number(),
  dueSkillCount: z.number(),
  stackWordCount: z.number(),
  ownCourseCount: z.number(),
  upcoming7Days: z.array(
    z.object({
      dayOffset: z.number(),
      day: z.number(),
      dueCount: z.number(),
      load: z.number(),
    }),
  ),
  weakErrorTags: z.array(
    z.object({
      tag: z.string(),
      count: z.number(),
      lastAt: z.number(),
      say: z.string().nullable(),
    }),
  ),
  courseProgress: z
    .object({
      source: z.enum(['own', 'course']),
      startUnit: z.string().nullable(),
      totalUnits: z.number(),
      startedUnits: z.number(),
      safeUnits: z.number(),
      nextUnitId: z.string().nullable(),
    })
    .nullable(),
});

const stackAddInput = z.object({
  lang: langSchema,
  glossLang: langSchema.optional(),
  words: z
    .array(
      z.object({
        lemma: z.string().min(1).max(120),
        gloss: z.string().min(1).max(200),
        context: z.string().max(240).optional(),
        contextGloss: z.string().max(240).optional(),
        contextForm: z.string().max(120).optional(),
      }),
    )
    .min(1)
    .max(20),
});

const stackAddOutput = z.object({
  lang: langSchema,
  glossLang: langSchema,
  added: z.array(
    z.object({
      id: z.string(),
      lemma: z.string(),
      gloss: z.string(),
      conceptId: z.string().nullable(),
      glossSource: z.enum(['list', 'own']),
      updatedExisting: z.boolean(),
    }),
  ),
  syncedSeq: z.number().nullable(),
});

const noteSaveInput = z.object({
  title: z.string().min(1).max(120),
  body: z.string().min(1).max(8000),
  lang: langSchema.optional(),
  explainIn: explainLangSchema.optional(),
});

const noteSaveOutput = z.object({
  id: z.string(),
  title: z.string(),
  lang: langSchema,
  explainIn: explainLangSchema,
  syncedSeq: z.number().nullable(),
});

const lessonStartInput = z.object({
  mode: z.enum(['today', 'short', 'unit', 'vocab', 'topic', 'own-course']),
  lang: langSchema.optional(),
  unitId: z.string().min(1).max(120).optional(),
  topic: z.string().min(1).max(60).optional(),
  courseId: z.string().min(1).max(120).optional(),
  limit: z.number().int().min(1).max(15).default(8),
  voiceMode: z.boolean().default(false),
  timezoneOffsetMinutes: z.number().int().min(-720).max(840).optional(),
});

const lessonStepOutput = z.object({
  stepKind: z.enum(['exercise', 'word-recall', 'word-meet', 'rule']),
  itemKey: z.string(),
  exerciseId: z.string().nullable(),
  type: z.enum(['gap', 'choose', 'order', 'form', 'translate', 'recall', 'flip', 'meet', 'rule']),
  prompt: z.string(),
  sentence: z.string().nullable(),
  cue: z.string().nullable(),
  lemma: z.string().nullable(),
  slot: z.string().nullable(),
  options: z.array(z.string()).nullable(),
  chips: z.array(z.string()).nullable(),
  situation: z.string().nullable(),
  before: z.object({ who: z.string(), text: z.string(), meaning: z.string() }).nullable(),
  answerCount: z.number().nullable(),
  ruleShort: z.string().nullable(),
  ruleBody: z.string().nullable(),
  contrast: z.string().nullable(),
  teacherNote: z.string().nullable(),
  reason: z.string(),
  spokenHint: z.string().nullable(),
});

const lessonStartOutput = z.object({
  mode: z.enum(['today', 'short', 'unit', 'vocab', 'topic', 'own-course']),
  lang: langSchema,
  glossLang: langSchema,
  explainIn: explainLangSchema,
  voiceMode: z.boolean(),
  day: z.number(),
  dayState: z.string().nullable(),
  estimatedMinutes: z.number(),
  unitContext: z
    .object({
      id: z.string(),
      title: z.string(),
      rule: ruleOutput,
      teacherNote: z.string().nullable(),
      tags: z.array(z.object({ id: z.string(), say: z.string() })),
    })
    .nullable(),
  steps: z.array(lessonStepOutput),
  voiceGuidance: z.string().nullable(),
});

const lessonSubmitInput = z.object({
  lang: langSchema,
  itemKey: z.string().min(1).max(200),
  exerciseId: z.string().min(1).max(160).optional(),
  answer: z.string().max(400),
  hintUsed: z.boolean().default(false),
  retry: z.boolean().default(false),
  nudged: z.boolean().default(false),
  voiceMode: z.boolean().default(false),
  selfRating: z.enum(['again', 'hard', 'good', 'easy']).optional(),
  timezoneOffsetMinutes: z.number().int().min(-720).max(840).optional(),
});

const lessonSubmitOutput = z.object({
  kind: z.enum(['nudge', 'verdict']),
  nudgeReason: z.string().nullable(),
  nudgeMessage: z.string().nullable(),
  verdict: z.enum(['correct', 'miss', 'not-checked']).nullable(),
  spokenCorrect: z.boolean().nullable(),
  expected: z.string().nullable(),
  slip: z.enum(['mark', 'letter', 'typo']).nullable(),
  errorTag: z.string().nullable(),
  verifiedExplanation: z
    .object({
      frame: z.enum(['right', 'right-exact-form', 'different', 'not-checked']),
      say: z.string().nullable(),
      tagSay: z.string().nullable(),
      why: z.string().nullable(),
      ruleShort: z.string().nullable(),
      linkToRule: z.boolean(),
    })
    .nullable(),
  srs: z
    .object({
      rating: z.enum(['again', 'hard', 'good', 'easy']),
      nextDueDay: z.number().nullable(),
      stability: z.number().nullable(),
      syncedSeq: z.number().nullable(),
    })
    .nullable(),
});

const sceneStartInput = z.object({
  lang: langSchema,
  sceneId: z.string().min(1).max(120).optional(),
  explainIn: explainLangSchema.optional(),
});

const sceneStartOutput = z.object({
  id: z.string(),
  lang: langSchema,
  title: z.string(),
  level: z.enum(['A1', 'A2']),
  setting: z.string(),
  partner: z.object({
    name: z.string(),
    who: z.string(),
    address: z.string(),
  }),
  goals: z.array(
    z.object({
      id: z.string(),
      say: z.string(),
      model: z.string(),
      gloss: glossMapSchema,
    }),
  ),
  talk: z
    .object({
      role: z.string(),
      opening: z.string(),
      close: z.string(),
      facts: z.array(z.string()),
      knows: z.array(z.string()),
      unknown: z.string(),
      maxTurns: z.number(),
    })
    .nullable(),
  focusWords: z.array(
    z.object({
      lemma: z.string(),
      gloss: z.string(),
      itemKey: z.string(),
      due: z.boolean(),
    }),
  ),
});

const sceneFinishInput = z.object({
  lang: langSchema,
  sceneId: z.string().min(1).max(120),
  learnerLines: z.array(z.string().max(400)).max(40),
  candidateWords: z
    .array(
      z.object({
        lemma: z.string().min(1).max(120),
        gloss: z.string().min(1).max(200),
        context: z.string().max(240).optional(),
      }),
    )
    .max(15)
    .optional(),
  saveSummaryNote: z.boolean().default(false),
  summaryText: z.string().max(4000).optional(),
});

const sceneFinishOutput = z.object({
  sceneId: z.string(),
  lang: langSchema,
  goalsCompleted: z.array(z.object({ id: z.string(), say: z.string(), model: z.string() })),
  goalsRemaining: z.array(z.object({ id: z.string(), say: z.string(), model: z.string() })),
  suggestedStackAdds: z.array(
    z.object({
      lemma: z.string(),
      gloss: z.string(),
      context: z.string().nullable(),
      alreadyInStack: z.boolean(),
    }),
  ),
  savedNoteId: z.string().nullable(),
  syncedSeq: z.number().nullable(),
});

const courseValidateInput = z.object({
  course: jsonObjectInputSchema,
});

const courseValidateOutput = z.object({
  valid: z.boolean(),
  bytes: z.number(),
  schemaErrors: z.array(z.object({ path: z.string(), message: z.string() })),
  faults: z.array(z.object({ partId: z.string(), itemId: z.string(), message: z.string() })),
  doubts: z.array(z.object({ partId: z.string(), itemId: z.string(), message: z.string() })),
  summary: z
    .object({
      parts: z.number(),
      totalExercises: z.number(),
      words: z.number(),
    })
    .nullable(),
});

const courseSaveInput = z.object({
  course: jsonObjectInputSchema,
  addWordsToStack: z.boolean().default(true),
});

const courseSaveOutput = z.object({
  courseId: z.string(),
  version: z.number(),
  appPath: z.string(),
  stackWordsAdded: z.number(),
  syncedSeq: z.number().nullable(),
});

///////////////////////////////////////////////////////////////////////////////
// Public + Authenticated Registration
///////////////////////////////////////////////////////////////////////////////

export function registerKenningCapabilities(server: McpServer, ctx: McpContext): void {
  registerPublicTools(server, ctx);
  registerPublicResources(server, ctx);

  if (ctx.mode === 'authenticated') {
    registerAuthenticatedTools(server, ctx);
    registerAuthenticatedResources(server, ctx);
    registerPrompts(server);
  }
}

function registerPublicTools(server: McpServer, ctx: McpContext): void {
  // 1. curriculum_list
  server.registerTool(
    'curriculum_list',
    {
      title: 'List Curriculum',
      description:
        'List available languages, built-in grammar units, vocabulary topic packs, roleplay scenes, public shared courses, and (when authenticated) the learner own courses.',
      inputSchema: curriculumListInput,
      outputSchema: curriculumListOutput,
      annotations: { readOnlyHint: true, idempotentHint: true, destructiveHint: false, openWorldHint: false },
    },
    (args) =>
      runScopedTool(
        ctx,
        { name: 'curriculum_list', requiredScope: 'curriculum:read', outputSchema: curriculumListOutput },
        args,
        async (input) => {
      const availableLanguages = await ctx.packs.listAvailableLanguages();
      const targetLanguages = input.lang !== undefined ? [input.lang] : availableLanguages;
      const [loadedLexicon, coursePacks, sharedRaw] = await Promise.all([
        ctx.packs.getLexicon(),
        Promise.all(targetLanguages.map((lang) => ctx.packs.getCoursePack(lang))),
        input.includeShared ? listPublicCoursesFor(ctx, { lang: input.lang }) : Promise.resolve([]),
      ]);

      const units: z.output<typeof curriculumListOutput>['units'] = [];
      const scenes: z.output<typeof curriculumListOutput>['scenes'] = [];

      for (const pack of coursePacks) {
        if (pack === null) continue;
        for (const unit of pack.units.toSorted((a, b) => a.order - b.order)) {
          units.push({
            id: unit.id,
            lang: unit.lang,
            order: unit.order,
            level: unit.level,
            title: unit.title,
            goal: unit.goal,
            shortRule: unit.rule.short,
            exerciseCount: unit.items.length,
          });
        }
        for (const scene of pack.scenes) {
          scenes.push({
            id: scene.id,
            lang: scene.lang,
            level: scene.level,
            title: scene.title,
            setting: scene.setting,
            hasTalk: scene.talk !== undefined,
          });
        }
      }

      const concepts = loadedLexicon?.pack.concepts ?? [];
      const topicCounts = new Map<string, number>();
      for (const concept of concepts) {
        topicCounts.set(concept.topic, (topicCounts.get(concept.topic) ?? 0) + 1);
      }
      const topics = TOPICS.map((id) => ({ id, conceptCount: topicCounts.get(id) ?? 0 }));

      const sharedCourses = sharedRaw.map((card) => ({
        id: card.id,
        version: card.version,
        lang: card.lang,
        level: card.level,
        explainIn: card.explainIn,
        title: card.title,
        goal: card.goal,
        parts: card.parts,
        exercises: card.exercises,
        sharedBy: card.sharedBy,
        readBy: card.readBy,
        rough: card.rough,
        day: card.day,
      }));

      let ownCourses: z.output<typeof curriculumListOutput>['ownCourses'] = [];
      if (
        ctx.mode === 'authenticated' &&
        ctx.auth !== null &&
        input.includeOwn &&
        hasScope(ctx.auth.scopes, 'progress:read')
      ) {
        const snapshot = await snapshotFor(ctx, ctx.auth.userId);
        ownCourses = snapshot.ownCourses(input.lang).map(({ course }) => ({
          id: course.id,
          version: course.version,
          lang: course.lang,
          level: course.level,
          explainIn: course.explainIn,
          title: course.title,
          goal: course.goal,
          parts: course.parts.length,
          exercises: course.parts.reduce((sum, part) => sum + part.items.length, 0),
        }));
      }

      return { availableLanguages, units, topics, scenes, sharedCourses, ownCourses };
        },
      ),
  );

  // 2. course_get
  server.registerTool(
    'course_get',
    {
      title: 'Get Course or Grammar Unit',
      description:
        'Fetch verified grammar rules, examples, contrast notes, teacher notes, error tags, and exercise prompts for a built-in unit, learner own course, or public shared course.',
      inputSchema: courseGetInput,
      outputSchema: courseGetOutput,
      annotations: { readOnlyHint: true, idempotentHint: true, destructiveHint: false, openWorldHint: false },
    },
    (args) =>
      runScopedTool(
        ctx,
        { name: 'course_get', requiredScope: 'curriculum:read', outputSchema: courseGetOutput },
        args,
        async (input) => {
      if (input.kind === 'unit') {
        const searchLangs = input.lang !== undefined ? [input.lang] : await ctx.packs.listAvailableLanguages();
        let foundPack: CoursePack | null = null;
        let foundUnit: Unit | null = null;
        for (const lang of searchLangs) {
          const pack = await ctx.packs.getCoursePack(lang);
          const candidate = pack?.units.find((unit) => unit.id === input.id) ?? null;
          if (pack !== null && candidate !== null) {
            foundPack = pack;
            foundUnit = candidate;
            break;
          }
        }
        if (foundPack === null || foundUnit === null) {
          throw new ToolFailure(`Unit not found: ${input.id}`, 'error');
        }
        const explainIn: ExplainLang = input.explainIn ?? 'en';
        const glossLang = defaultGlossLang(foundUnit.lang);
        const tagsMap = new Map(foundPack.tags.map((tag) => [tag.id, tag] as const));
        const rule = formatUnitRule(foundUnit, explainIn, input.voiceMode);
        const teacherNote = unitTeacherNote(foundPack.teacherNotes, foundUnit.id, explainIn);
        const tags = unitTagsFor(foundUnit, tagsMap, explainIn);
        const exercises = input.includeExercises
          ? foundUnit.items.map((item) =>
              formatExercisePrompt({
                item,
                itemKey: skillKey(foundUnit.lang, foundUnit.id),
                lang: foundUnit.lang,
                glossLang,
                explainIn,
                seed: `course_get:${foundUnit.id}`,
              }),
            )
          : [];
        const part = {
          id: foundUnit.id,
          order: foundUnit.order,
          title: foundUnit.title[explainIn],
          goal: foundUnit.goal[explainIn],
          rule,
          teacherNote,
          tags,
          words: [],
          exercises,
        };
        return {
          kind: 'unit' as const,
          id: foundUnit.id,
          lang: foundUnit.lang,
          level: foundUnit.level,
          explainIn,
          title: foundUnit.title[explainIn],
          goal: foundUnit.goal[explainIn],
          version: null,
          rule,
          teacherNote,
          tags,
          exercises,
          parts: [part],
          sharedMeta: null,
        };
      }

      if (input.kind === 'own') {
        if (ctx.mode !== 'authenticated' || ctx.auth === null || !hasScope(ctx.auth.scopes, 'progress:read')) {
          throw new ToolFailure('Missing required scope: progress:read', 'denied');
        }
        const snapshot = await snapshotFor(ctx, ctx.auth.userId);
        const entry = snapshot.ownCourseById(input.id);
        if (entry === null) {
          throw new ToolFailure(`Own course not found: ${input.id}`, 'error');
        }
        return formatOwnOrSharedCourse({
          kind: 'own',
          course: entry.course,
          includeExercises: input.includeExercises,
          voiceMode: input.voiceMode,
          sharedMeta: null,
        });
      }

      const publicCourse = await getPublicCourseFor(ctx, input.id);
      if (publicCourse === null) {
        throw new ToolFailure(`Shared course not found: ${input.id}`, 'error');
      }
      return formatOwnOrSharedCourse({
        kind: 'shared',
        course: publicCourse.course,
        includeExercises: input.includeExercises,
        voiceMode: input.voiceMode,
        sharedMeta: {
          sharedBy: publicCourse.sharedBy,
          readBy: publicCourse.readBy,
          rough: publicCourse.rough,
          day: publicCourse.day,
          licence: publicCourse.licence,
        },
      });
        },
      ),
  );

  // 3. dictionary_lookup
  server.registerTool(
    'dictionary_lookup',
    {
      title: 'Dictionary Lookup',
      description:
        'Deterministic word, inflected form, and phrase lookup against Kenning packs, including matching grammar unit triggers and verified teacher notes.',
      inputSchema: dictionaryLookupInput,
      outputSchema: dictionaryLookupOutput,
      annotations: { readOnlyHint: true, idempotentHint: true, destructiveHint: false, openWorldHint: false },
    },
    (args) =>
      runScopedTool(
        ctx,
        { name: 'dictionary_lookup', requiredScope: 'curriculum:read', outputSchema: dictionaryLookupOutput },
        args,
        async (input) => {
      const glossLang = input.glossLang ?? defaultGlossLang(input.lang);
      const [loadedLexicon, coursePack] = await Promise.all([
        ctx.packs.getLexicon(),
        ctx.packs.getCoursePack(input.lang),
      ]);

      const unitOfSlot = async (_lang: Lang, slot: string): Promise<string | null> =>
        coursePack?.units.find((unit) => unit.triggers?.slots.includes(slot))?.id ?? null;

      const lookUp = createLookUpWord({
        lexicon: async () => loadedLexicon?.lexicon ?? null,
        device: async () => null,
        guess: async () => null,
        unitOfSlot,
        hintLang: () => glossLang,
      });

      const answer = await lookUp({ surface: input.query.trim(), lang: input.lang, into: glossLang });
      const entries = answer.layers.flatMap((layer) => {
        if (layer.source !== 'list') return [];
        return [
          {
            lemma: layer.lemma,
            pos: layer.pos,
            article: layer.article,
            plural: layer.plural,
            senses: layer.senses.map((sense) => {
              const noteEn = wordTeacherNote(coursePack?.teacherNotes, sense.conceptId, 'en');
              const noteDe = wordTeacherNote(coursePack?.teacherNotes, sense.conceptId, 'de');
              return {
                conceptId: sense.conceptId,
                gloss: sense.gloss,
                hint: sense.hint,
                example:
                  sense.example === null
                    ? null
                    : { target: plain(sense.example.target), gloss: sense.example.gloss },
                notes: sense.notes ?? [],
                teacherNote: noteEn === null && noteDe === null ? null : { en: noteEn, de: noteDe },
              };
            }),
          },
        ];
      });

      const phraseFound = loadedLexicon?.lexicon.phrase(input.query.trim(), input.lang) ?? null;
      const phrase =
        phraseFound === null
          ? null
          : {
              id: phraseFound.id,
              topic: phraseFound.topic,
              texts: phraseFound.texts[input.lang].map((entry) => ({
                text: entry.text,
                register: entry.register ?? null,
              })),
              glossTexts: phraseFound.texts[glossLang].map((entry) => ({
                text: entry.text,
                register: entry.register ?? null,
              })),
            };

      const triggeredUnitIds = new Set<string>();
      for (const form of answer.forms) {
        if (form.unitId !== null) triggeredUnitIds.add(form.unitId);
      }
      const queryKeys = new Set<string>([
        listKey(input.query, input.lang),
        ...entries.map((entry) => listKey(entry.lemma, input.lang)),
      ]);
      for (const unit of coursePack?.units ?? []) {
        const matchesWord = (unit.triggers?.words ?? []).some((triggerWord) =>
          queryKeys.has(listKey(triggerWord, input.lang)),
        );
        if (matchesWord) triggeredUnitIds.add(unit.id);
      }
      const triggeredUnits = (coursePack?.units ?? [])
        .filter((unit) => triggeredUnitIds.has(unit.id))
        .map((unit) => ({
          unitId: unit.id,
          title: unit.title,
          shortRule: unit.rule.short,
        }));

      return {
        query: input.query.trim(),
        lang: input.lang,
        glossLang,
        found: entries.length > 0 || answer.forms.length > 0 || phrase !== null,
        entries,
        forms: answer.forms,
        phrase,
        triggeredUnits,
      };
        },
      ),
  );
}

function formatOwnOrSharedCourse({
  kind,
  course,
  includeExercises,
  voiceMode,
  sharedMeta,
}: {
  kind: 'own' | 'shared';
  course: OwnCourse;
  includeExercises: boolean;
  voiceMode: boolean;
  sharedMeta: z.output<typeof courseGetOutput>['sharedMeta'];
}): z.output<typeof courseGetOutput> {
  const explainIn = course.explainIn;
  const formattedParts = course.parts.map((part) => {
    const { unit, tags } = toUnit(course, part);
    const tagsMap = new Map(tags.map((tag) => [tag.id, tag] as const));
    const exercises = includeExercises
      ? unit.items.map((item) =>
          formatExercisePrompt({
            item,
            itemKey: skillKey(course.lang, unit.id),
            lang: course.lang,
            glossLang: explainIn,
            explainIn,
            seed: `course_get:${course.id}:${part.id}`,
          }),
        )
      : [];
    return {
      id: unit.id,
      order: unit.order,
      title: part.title,
      goal: part.goal,
      rule: formatUnitRule(unit, explainIn, voiceMode),
      teacherNote: null,
      tags: unitTagsFor(unit, tagsMap, explainIn),
      words: part.words.map((entry) => ({ word: entry.word, meaning: entry.meaning })),
      exercises,
    };
  });
  const firstPart = formattedParts[0] ?? null;
  return {
    kind,
    id: course.id,
    lang: course.lang,
    level: course.level,
    explainIn,
    title: course.title,
    goal: course.goal,
    version: course.version,
    rule: firstPart?.rule ?? null,
    teacherNote: null,
    tags: formattedParts.flatMap((part) => part.tags),
    exercises: formattedParts.flatMap((part) => part.exercises),
    parts: formattedParts,
    sharedMeta,
  };
}

function registerAuthenticatedTools(server: McpServer, ctx: McpContext): void {
  // 4. learner_overview
  server.registerTool(
    'learner_overview',
    {
      title: 'Learner Overview',
      description:
        'Read the learner profile, active language, due word and skill counts, 7-day upcoming review load, recent weak error tags, own courses, and course progress.',
      inputSchema: learnerOverviewInput,
      outputSchema: learnerOverviewOutput,
      annotations: { readOnlyHint: true, idempotentHint: true, destructiveHint: false, openWorldHint: false },
    },
    (args) =>
      runScopedTool(
        ctx,
        { name: 'learner_overview', requiredScope: 'progress:read', outputSchema: learnerOverviewOutput },
        args,
        async (input) => {
      const auth = requireAuth(ctx);
      const snapshot = await snapshotFor(ctx, auth.userId);
      const now = ctx.now();
      const today = learningDay(now, input.timezoneOffsetMinutes);
      const person = snapshot.personProfile();
      const activeLang = input.lang ?? activeLangOf({ profiles: snapshot.profiles, items: snapshot.items });
      const explainIn: ExplainLang = person?.explainIn ?? 'en';
      const langProfile = activeLang === null ? null : snapshot.languageProfile(activeLang);
      const glossLang = glossLangOf({ lang: activeLang, profile: langProfile, rows: snapshot.items });

      const activeCards = [...snapshot.cards.values()].filter(
        (card) => card.status === 'active' && (activeLang === null || langOfKey(card.itemKey) === activeLang),
      );
      const dueWordCount = activeCards.filter((card) => card.kind === 'word' && card.dueDay <= today).length;
      const dueSkillCount = activeCards.filter((card) => card.kind === 'skill' && card.dueDay <= today).length;
      const upcoming7Days = Array.from({ length: 7 }, (_, index) => {
        const day = today + index + 1;
        const cardsOnDay = activeCards.filter((card) => card.dueDay === day);
        return {
          dayOffset: index + 1,
          day,
          dueCount: cardsOnDay.length,
          load: cardsOnDay.reduce((sum, card) => sum + costOf(card), 0),
        };
      });

      const coursePack = activeLang === null ? null : await ctx.packs.getCoursePack(activeLang);
      const ownParts = activeLang === null ? { units: [], tags: [] } : snapshot.ownPartsFor(activeLang);
      const tagMap = new Map<string, ErrorTag>([
        ...(coursePack?.tags ?? []).map((tag) => [tag.id, tag] as const),
        ...ownParts.tags.map((tag) => [tag.id, tag] as const),
      ]);

      const weakErrorTags =
        activeLang === null
          ? []
          : snapshot.weakErrorTags(activeLang, 14).map((entry) => ({
              tag: entry.tag,
              count: entry.count,
              lastAt: entry.lastAt,
              say: tagMap.get(entry.tag)?.say[explainIn] ?? null,
            }));

      const stackWordCount =
        activeLang === null
          ? snapshot.items.length
          : snapshot.items.filter((item) => item.lang === activeLang).length;
      const ownCourseCount = snapshot.ownCourses(activeLang ?? undefined).length;

      let courseProgress: z.output<typeof learnerOverviewOutput>['courseProgress'] = null;
      if (activeLang !== null) {
        const orderedUnits = (coursePack?.units ?? []).toSorted((a, b) => a.order - b.order);
        let startedUnits = 0;
        let safeUnits = 0;
        let nextUnitId: string | null = null;
        for (const unit of orderedUnits) {
          const card = snapshot.cards.get(skillKey(activeLang, unit.id));
          if (card !== undefined) {
            startedUnits += 1;
            if (card.stability >= SAFE_STABILITY_DAYS) safeUnits += 1;
          } else if (nextUnitId === null) {
            nextUnitId = unit.id;
          }
        }
        courseProgress = {
          source: langProfile?.source ?? 'own',
          startUnit: langProfile?.startUnit ?? null,
          totalUnits: orderedUnits.length,
          startedUnits,
          safeUnits,
          nextUnitId,
        };
      }

      return {
        today,
        activeLang,
        explainIn,
        glossLang,
        dueWordCount,
        dueSkillCount,
        stackWordCount,
        ownCourseCount,
        upcoming7Days,
        weakErrorTags,
        courseProgress,
      };
        },
      ),
  );

  // 5. stack_add
  server.registerTool(
    'stack_add',
    {
      title: 'Add Words to Practice Stack',
      description:
        'Add one or more words to the learner synced practice stack, matching the server lexicon when available.',
      inputSchema: stackAddInput,
      outputSchema: stackAddOutput,
      annotations: { readOnlyHint: false, idempotentHint: true, destructiveHint: false, openWorldHint: false },
    },
    (args) =>
      runScopedTool(
        ctx,
        { name: 'stack_add', requiredScope: 'practice:write', outputSchema: stackAddOutput },
        args,
        async (input) => {
      const auth = requireAuth(ctx);
      const now = ctx.now();
      const [snapshot, loadedLexicon] = await Promise.all([
        snapshotFor(ctx, auth.userId),
        ctx.packs.getLexicon(),
      ]);
      const langProfile = snapshot.languageProfile(input.lang);
      const glossLang = input.glossLang ?? langProfile?.glossLang ?? defaultGlossLang(input.lang);
      if (glossLang === input.lang) {
        throw new ToolFailure('glossLang must differ from lang', 'error');
      }

      const existingById = new Map(snapshot.items.map((item) => [item.id, item] as const));
      const added: z.output<typeof stackAddOutput>['added'] = [];
      let syncedSeq: number | null = null;

      for (const wordInput of input.words) {
        const rawLemma = wordInput.lemma.trim();
        const rawGloss = wordInput.gloss.trim();
        const matches = loadedLexicon?.lexicon.words(rawLemma, input.lang) ?? [];
        const matched = matchLexiconConcept(matches, rawGloss, glossLang);
        const resolvedLemma = matched !== null && matched.headword === matched.word.lemma ? matched.word.lemma : rawLemma;
        const conceptId = matched?.concept.id ?? null;
        const glossSource: 'list' | 'own' = matched !== null ? 'list' : 'own';

        const id = learnerItemId({ lang: input.lang, lemma: resolvedLemma, glossLang });
        const existing = existingById.get(id);

        const row: LearnerItem = {
          id,
          lang: input.lang,
          lemma: resolvedLemma,
          glossLang,
          gloss: rawGloss,
          glossSource,
          conceptId,
          source: 'tutor',
          entryId: existing?.entryId ?? null,
          context: wordInput.context?.trim() || existing?.context || null,
          contextGloss: wordInput.contextGloss?.trim() || existing?.contextGloss || null,
          contextForm: wordInput.contextForm?.trim() || existing?.contextForm || null,
          addedAt: existing?.addedAt ?? now,
          lookups: existing !== undefined ? existing.lookups + 1 : 1,
          lastLookupAt: now,
        };

        const result = await upsertRowFor(ctx, {
          userId: auth.userId,
          deviceId: auth.deviceId,
          collection: 'items',
          row,
          now,
        });
        const seq = assertRowPushSucceeded(result, `word ${resolvedLemma}`);
        if (seq !== null) syncedSeq = seq;
        added.push({
          id,
          lemma: resolvedLemma,
          gloss: rawGloss,
          conceptId,
          glossSource,
          updatedExisting: existing !== undefined,
        });
      }

      return { lang: input.lang, glossLang, added, syncedSeq };
        },
      ),
  );

  // 6. note_save
  server.registerTool(
    'note_save',
    {
      title: 'Save Study Note',
      description: 'Save a study note into the learner synced documents as a tutor-note row.',
      inputSchema: noteSaveInput,
      outputSchema: noteSaveOutput,
      annotations: { readOnlyHint: false, idempotentHint: false, destructiveHint: false, openWorldHint: false },
    },
    (args) =>
      runScopedTool(
        ctx,
        { name: 'note_save', requiredScope: 'practice:write', outputSchema: noteSaveOutput },
        args,
        async (input) => {
      const auth = requireAuth(ctx);
      const now = ctx.now();
      const snapshot = await snapshotFor(ctx, auth.userId);
      const person = snapshot.personProfile();
      const resolvedLang =
        input.lang ?? activeLangOf({ profiles: snapshot.profiles, items: snapshot.items }) ?? 'de';
      const resolvedExplainIn: ExplainLang = input.explainIn ?? person?.explainIn ?? 'en';
      const title = input.title.trim();
      const bodyText = input.body.trim();
      const docId = `mcp-note:${randomUUID()}`;

      const row: DocumentRow = {
        id: docId,
        kind: 'tutor-note',
        at: now,
        title,
        from: resolvedLang,
        to: resolvedExplainIn,
        body: toModelNoteBody({
          anchor: { kind: 'free', lang: resolvedLang, topic: title },
          question: title,
          text: bodyText,
          auth,
        }),
        model: auth.label,
      };

      const result = await upsertRowFor(ctx, {
        userId: auth.userId,
        deviceId: auth.deviceId,
        collection: 'documents',
        row,
        now,
      });
      const syncedSeq = assertRowPushSucceeded(result, 'study note');
      return { id: docId, title, lang: resolvedLang, explainIn: resolvedExplainIn, syncedSeq };
        },
      ),
  );

  // 7. lesson_start
  server.registerTool(
    'lesson_start',
    {
      title: 'Start Lesson Packet',
      description:
        'Build a self-contained lesson packet in one call for today, short review, a specific unit, vocabulary stack, topic pack, or own course.',
      inputSchema: lessonStartInput,
      outputSchema: lessonStartOutput,
      annotations: { readOnlyHint: true, idempotentHint: false, destructiveHint: false, openWorldHint: false },
    },
    (args) =>
      runScopedTool(
        ctx,
        { name: 'lesson_start', requiredScope: 'progress:read', outputSchema: lessonStartOutput },
        args,
        async (input) => {
      const auth = requireAuth(ctx);
      const now = ctx.now();
      const today = learningDay(now, input.timezoneOffsetMinutes);
      const snapshot = await snapshotFor(ctx, auth.userId);
      const person = snapshot.personProfile();
      const baseExplainIn: ExplainLang = person?.explainIn ?? 'en';

      let targetOwnEntry =
        input.mode === 'own-course' && input.courseId !== undefined
          ? snapshot.ownCourseById(input.courseId)
          : null;
      if (input.mode === 'own-course' && targetOwnEntry === null && input.courseId !== undefined) {
        throw new ToolFailure(`Own course not found: ${input.courseId}`, 'error');
      }

      const availableLangs = await ctx.packs.listAvailableLanguages();
      const resolvedLang =
        input.lang ??
        targetOwnEntry?.course.lang ??
        activeLangOf({ profiles: snapshot.profiles, items: snapshot.items }) ??
        availableLangs[0] ??
        null;
      if (resolvedLang === null) {
        throw new ToolFailure('No active or available language found for this learner', 'error');
      }

      if (input.mode === 'own-course' && targetOwnEntry === null) {
        targetOwnEntry = snapshot.ownCourses(resolvedLang)[0] ?? null;
        if (targetOwnEntry === null) {
          throw new ToolFailure(`No own course found for language ${resolvedLang}`, 'error');
        }
      }

      const langProfile = snapshot.languageProfile(resolvedLang);
      const explainIn: ExplainLang = targetOwnEntry?.course.explainIn ?? baseExplainIn;
      const glossLang =
        targetOwnEntry?.course.explainIn ??
        glossLangOf({ lang: resolvedLang, profile: langProfile, rows: snapshot.items }) ??
        defaultGlossLang(resolvedLang);

      const [baseContent, coursePack, loadedLexicon] = await Promise.all([
        ctx.packs.getLanguageContent(resolvedLang),
        ctx.packs.getCoursePack(resolvedLang),
        ctx.packs.getLexicon(),
      ]);
      const { content, units: allUnits, tags: allTags } = withSnapshotOwnCourses(
        baseContent,
        snapshot,
        resolvedLang,
      );
      const hiddenExercises = new Set(
        liveEvents(snapshot.reviews).flatMap((event) => (event.kind === 'hide' ? [event.ref] : [])),
      );
      const voiceGuidance = input.voiceMode
        ? 'Voice mode active: keep each turn to 1 or 2 short sentences, wait for the learner to speak before revealing answers, and call lesson_submit(voiceMode: true) for every answer.'
        : null;

      if (input.mode === 'today' || input.mode === 'short') {
        const planner = createPlanner({
          store: snapshot.plannerStore,
          buildTime: ctx.buildTime,
          offsetMinutes: input.timezoneOffsetMinutes,
          course: async (lang) => ctx.packs.getCoursePack(lang),
          ownParts: async (lang) => snapshot.ownPartsFor(lang),
          topicWords: async () =>
            (loadedLexicon?.pack.concepts ?? []).map((concept) => ({
              conceptId: concept.id,
              topic: concept.topic,
            })),
          lemmaOf: async (conceptId, lang) =>
            loadedLexicon?.lexicon.concept(conceptId)?.words[lang].lemma ?? null,
          bankSentences: async (lang, lemma) =>
            ctx.packs.getBankSentences(lang, lemma, { withinReach: true }),
        });

        const planned = await planner.planToday(now);
        const chosenPlan = input.mode === 'short' && planned.short !== null ? planned.short : planned.full;
        const seed = `${today}:${input.mode}`;
        const steps: z.output<typeof lessonStepOutput>[] = [];

        for (let index = 0; index < chosenPlan.steps.length && steps.length < input.limit; index += 1) {
          const step = chosenPlan.steps[index];
          if (step === undefined) continue;
          const reason = formatStepReason(planned.reasons[index] ?? null, input.mode);

          if (step.kind === 'rule') {
            const unitId = unitIdOfKey(step.itemKey);
            const unit = allUnits.find((candidate) => candidate.id === unitId);
            if (unit === undefined) continue;
            steps.push({
              stepKind: 'rule',
              itemKey: step.itemKey,
              exerciseId: null,
              type: 'rule',
              prompt: unit.title[explainIn],
              sentence: null,
              cue: null,
              lemma: null,
              slot: null,
              options: null,
              chips: null,
              situation: null,
              before: null,
              answerCount: null,
              ruleShort: unit.rule.short[explainIn],
              ruleBody: unit.rule.body[explainIn],
              contrast: contrastForSource(unit, glossLang, explainIn),
              teacherNote: unitTeacherNote(coursePack?.teacherNotes, unit.id, explainIn),
              reason,
              spokenHint: input.voiceMode ? spokenHintForStep('rule', 'rule') : null,
            });
            continue;
          }

          if (step.kind === 'exercise') {
            const resolved = planner.resolveExercise(step);
            if (resolved === null) continue;
            const unitId = unitIdOfKey(step.itemKey);
            const unit = unitId === OWN_SENTENCES ? null : (allUnits.find((candidate) => candidate.id === unitId) ?? null);
            const formatted = formatExercisePrompt({
              item: resolved.item,
              itemKey: resolved.recordKey,
              lang: resolvedLang,
              glossLang,
              explainIn,
              seed,
            });
            steps.push({
              stepKind: 'exercise',
              itemKey: formatted.itemKey,
              exerciseId: formatted.id,
              type: formatted.type,
              prompt: formatted.prompt,
              sentence: formatted.sentence,
              cue: formatted.cue,
              lemma: formatted.lemma,
              slot: formatted.slot,
              options: formatted.options,
              chips: formatted.chips,
              situation: formatted.situation,
              before: formatted.before,
              answerCount: formatted.answerCount,
              ruleShort: unit?.rule.short[explainIn] ?? null,
              ruleBody: null,
              contrast: contrastForSource(unit, glossLang, explainIn),
              teacherNote: unit === null ? null : unitTeacherNote(coursePack?.teacherNotes, unit.id, explainIn),
              reason,
              spokenHint: input.voiceMode ? spokenHintForStep('exercise', formatted.type) : null,
            });
            continue;
          }

          const wordStep = buildWordStep({
            itemKey: step.itemKey,
            isMeet: step.kind === 'meet-word',
            content,
            coursePack,
            snapshot,
            glossLang,
            explainIn,
            hiddenExercises,
            reason,
            voiceMode: input.voiceMode,
          });
          if (wordStep !== null) steps.push(wordStep);
        }

        return {
          mode: input.mode,
          lang: resolvedLang,
          glossLang,
          explainIn,
          voiceMode: input.voiceMode,
          day: today,
          dayState: planned.card.state,
          estimatedMinutes:
            input.mode === 'short' && planned.card.shortMinutes !== null
              ? planned.card.shortMinutes
              : planned.card.minutes,
          unitContext: null,
          steps,
          voiceGuidance,
        };
      }

      if (input.mode === 'unit') {
        if (input.unitId === undefined) {
          throw new ToolFailure('unitId is required when mode is "unit"', 'error');
        }
        const unit = allUnits.find((candidate) => candidate.id === input.unitId);
        if (unit === undefined) {
          throw new ToolFailure(`Unit not found: ${input.unitId}`, 'error');
        }
        const teacherNote = unitTeacherNote(coursePack?.teacherNotes, unit.id, explainIn);
        const unitTags = unitTagsFor(unit, allTags, explainIn);
        const rule = formatUnitRule(unit, explainIn, input.voiceMode);
        const steps = unit.items.slice(0, input.limit).map((item) => {
          const formatted = formatExercisePrompt({
            item,
            itemKey: skillKey(resolvedLang, unit.id),
            lang: resolvedLang,
            glossLang,
            explainIn,
            seed: `${today}:unit:${unit.id}`,
          });
          return {
            stepKind: 'exercise' as const,
            itemKey: formatted.itemKey,
            exerciseId: formatted.id,
            type: formatted.type,
            prompt: formatted.prompt,
            sentence: formatted.sentence,
            cue: formatted.cue,
            lemma: formatted.lemma,
            slot: formatted.slot,
            options: formatted.options,
            chips: formatted.chips,
            situation: formatted.situation,
            before: formatted.before,
            answerCount: formatted.answerCount,
            ruleShort: unit.rule.short[explainIn],
            ruleBody: null,
            contrast: contrastForSource(unit, glossLang, explainIn),
            teacherNote,
            reason: `unit:${unit.id}`,
            spokenHint: input.voiceMode ? spokenHintForStep('exercise', formatted.type) : null,
          };
        });
        return {
          mode: 'unit' as const,
          lang: resolvedLang,
          glossLang,
          explainIn,
          voiceMode: input.voiceMode,
          day: today,
          dayState: null,
          estimatedMinutes: Math.max(1, Math.ceil((steps.length * 25) / 60)),
          unitContext: {
            id: unit.id,
            title: unit.title[explainIn],
            rule,
            teacherNote,
            tags: unitTags,
          },
          steps,
          voiceGuidance,
        };
      }

      if (input.mode === 'vocab') {
        const langItems = snapshot.items.filter((item) => item.lang === resolvedLang);
        const ranked = langItems
          .map((row) => {
            const keys = candidateKeys(row);
            const cards = keys.flatMap((key) => {
              const card = snapshot.cards.get(key);
              return card !== undefined && card.status === 'active' ? [card] : [];
            });
            const dueCard = cards.find((card) => card.dueDay <= today) ?? null;
            const anyCard = dueCard ?? cards[0] ?? null;
            const priority = dueCard !== null ? 0 : anyCard === null ? 1 : 2;
            const sortKey = dueCard?.dueDay ?? (anyCard === null ? -row.lastLookupAt : anyCard.dueDay);
            const chosenKey =
              dueCard?.itemKey ??
              (row.conceptId !== null
                ? conceptKey({
                    conceptId: row.conceptId,
                    lang: resolvedLang,
                    direction: row.gloss.trim() !== '' ? 'p' : 'r',
                  })
                : wordKey({
                    lang: resolvedLang,
                    lemma: row.lemma,
                    glossLang: row.glossLang,
                    direction: row.gloss.trim() !== '' ? 'p' : 'r',
                  }));
            return { row, chosenKey, priority, sortKey, due: dueCard !== null };
          })
          .toSorted((a, b) => a.priority - b.priority || a.sortKey - b.sortKey)
          .slice(0, input.limit);

        const steps: z.output<typeof lessonStepOutput>[] = [];
        for (const entry of ranked) {
          const step = buildWordStep({
            itemKey: entry.chosenKey,
            isMeet: false,
            content,
            coursePack,
            snapshot,
            glossLang,
            explainIn,
            hiddenExercises,
            reason: entry.due ? 'due' : 'vocab',
            voiceMode: input.voiceMode,
          });
          if (step !== null) steps.push(step);
        }

        return {
          mode: 'vocab' as const,
          lang: resolvedLang,
          glossLang,
          explainIn,
          voiceMode: input.voiceMode,
          day: today,
          dayState: null,
          estimatedMinutes: Math.max(1, Math.ceil((steps.length * 15) / 60)),
          unitContext: null,
          steps,
          voiceGuidance,
        };
      }

      if (input.mode === 'topic') {
        const validTopic = topicById(input.topic);
        if (validTopic === null) {
          throw new ToolFailure(`Unknown topic: ${input.topic ?? '(missing)'}. Valid topics: ${TOPICS.join(', ')}`, 'error');
        }
        const topicConcepts = (loadedLexicon?.pack.concepts ?? []).filter(
          (concept) => concept.topic === validTopic,
        );
        const rankedConcepts = topicConcepts
          .map((concept) => {
            const key = conceptKey({ conceptId: concept.id, lang: resolvedLang, direction: 'p' });
            const card = snapshot.cards.get(key) ?? null;
            const isHidden = card !== null && card.status !== 'active';
            const due = card !== null && card.status === 'active' && card.dueDay <= today;
            const priority = due ? 0 : card === null ? 1 : 2;
            return { concept, key, card, due, isHidden, priority };
          })
          .filter((entry) => !entry.isHidden)
          .toSorted(
            (a, b) =>
              a.priority - b.priority ||
              a.concept.band - b.concept.band ||
              (a.card?.dueDay ?? 0) - (b.card?.dueDay ?? 0),
          )
          .slice(0, input.limit);

        const steps: z.output<typeof lessonStepOutput>[] = rankedConcepts.map(({ concept, key, due }) => {
          const glossWord = concept.words[glossLang];
          const meaning = [glossWord.lemma, ...(glossWord.also ?? [])].join(', ');
          const hint = concept.hint?.[glossLang] ?? null;
          return {
            stepKind: 'word-recall',
            itemKey: key,
            exerciseId: null,
            type: 'recall',
            prompt: hint === null ? meaning : `${meaning} (${hint})`,
            sentence: null,
            cue: null,
            lemma: null,
            slot: null,
            options: null,
            chips: null,
            situation: null,
            before: null,
            answerCount: 1 + (concept.words[resolvedLang].also?.length ?? 0),
            ruleShort: null,
            ruleBody: null,
            contrast: null,
            teacherNote: wordTeacherNote(coursePack?.teacherNotes, concept.id, explainIn),
            reason: due ? `due:topic:${validTopic}` : `topic:${validTopic}`,
            spokenHint: input.voiceMode ? spokenHintForStep('word-recall', 'recall') : null,
          };
        });

        return {
          mode: 'topic' as const,
          lang: resolvedLang,
          glossLang,
          explainIn,
          voiceMode: input.voiceMode,
          day: today,
          dayState: null,
          estimatedMinutes: Math.max(1, Math.ceil((steps.length * 15) / 60)),
          unitContext: null,
          steps,
          voiceGuidance,
        };
      }

      // mode === 'own-course'
      if (targetOwnEntry === null) {
        throw new ToolFailure('Own course not found', 'error');
      }
      const { course } = targetOwnEntry;
      const ownUnits = course.parts.map((part) => toUnit(course, part));
      const selectedUnits =
        input.unitId !== undefined
          ? ownUnits.filter(({ unit }) => unit.id === input.unitId || unit.id.endsWith(`:${input.unitId}`))
          : ownUnits;
      if (selectedUnits.length === 0) {
        throw new ToolFailure(`Part not found in own course ${course.id}: ${input.unitId}`, 'error');
      }
      const firstOwnUnit = selectedUnits[0];
      const ownTagsMap = new Map(selectedUnits.flatMap(({ tags }) => tags).map((tag) => [tag.id, tag] as const));
      const steps: z.output<typeof lessonStepOutput>[] = [];

      for (const { unit } of selectedUnits) {
        for (const item of unit.items) {
          if (steps.length >= input.limit) break;
          const formatted = formatExercisePrompt({
            item,
            itemKey: skillKey(course.lang, unit.id),
            lang: course.lang,
            glossLang: course.explainIn,
            explainIn: course.explainIn,
            seed: `${today}:own:${course.id}`,
          });
          steps.push({
            stepKind: 'exercise',
            itemKey: formatted.itemKey,
            exerciseId: formatted.id,
            type: formatted.type,
            prompt: formatted.prompt,
            sentence: formatted.sentence,
            cue: formatted.cue,
            lemma: formatted.lemma,
            slot: formatted.slot,
            options: formatted.options,
            chips: formatted.chips,
            situation: formatted.situation,
            before: formatted.before,
            answerCount: formatted.answerCount,
            ruleShort: unit.rule.short[course.explainIn],
            ruleBody: null,
            contrast: null,
            teacherNote: null,
            reason: `own-course:${course.id}`,
            spokenHint: input.voiceMode ? spokenHintForStep('exercise', formatted.type) : null,
          });
        }
        if (steps.length >= input.limit) break;
      }

      return {
        mode: 'own-course' as const,
        lang: course.lang,
        glossLang: course.explainIn,
        explainIn: course.explainIn,
        voiceMode: input.voiceMode,
        day: today,
        dayState: null,
        estimatedMinutes: Math.max(1, Math.ceil((steps.length * 25) / 60)),
        unitContext:
          firstOwnUnit === undefined
            ? null
            : {
                id: firstOwnUnit.unit.id,
                title: firstOwnUnit.unit.title[course.explainIn],
                rule: formatUnitRule(firstOwnUnit.unit, course.explainIn, input.voiceMode),
                teacherNote: null,
                tags: unitTagsFor(firstOwnUnit.unit, ownTagsMap, course.explainIn),
              },
        steps,
        voiceGuidance,
      };
        },
      ),
  );

  // 8. lesson_submit
  server.registerTool(
    'lesson_submit',
    {
      title: 'Submit and Grade Answer',
      description:
        'Deterministically check an exercise or word recall answer, return Kenning verified feedback, and append an FSRS review event without storing raw learner text.',
      inputSchema: lessonSubmitInput,
      outputSchema: lessonSubmitOutput,
      annotations: { readOnlyHint: false, idempotentHint: false, destructiveHint: false, openWorldHint: false },
    },
    (args) =>
      runScopedTool(
        ctx,
        { name: 'lesson_submit', requiredScope: 'practice:write', outputSchema: lessonSubmitOutput },
        args,
        async (input) => {
      const auth = requireAuth(ctx);
      const now = ctx.now();
      const [snapshot, baseContent] = await Promise.all([
        snapshotFor(ctx, auth.userId),
        ctx.packs.getLanguageContent(input.lang),
      ]);
      const person = snapshot.personProfile();
      const baseExplainIn: ExplainLang = person?.explainIn ?? 'en';
      const langProfile = snapshot.languageProfile(input.lang);
      const glossLang =
        glossLangOf({ lang: input.lang, profile: langProfile, rows: snapshot.items }) ??
        defaultGlossLang(input.lang);

      const { content, units: allUnits, tags: allTags, knownForms } = withSnapshotOwnCourses(
        baseContent,
        snapshot,
        input.lang,
      );

      let unit: Unit | null = null;
      let exercise: ExerciseItem | null = null;
      let exerciseKind: AnswerEvent['exercise'] = 'recall';
      let resolvedExerciseId: string | null = input.exerciseId ?? null;
      let written = input.answer;
      let checkResult: CheckResult;
      let feedbackLang: Lang = input.lang;
      let explainIn: ExplainLang = baseExplainIn;

      if (cardKindOf(input.itemKey) === 'skill') {
        const unitId = unitIdOfKey(input.itemKey);
        unit = allUnits.find((candidate) => candidate.id === unitId) ?? null;
        if (unit === null) {
          throw new ToolFailure(`Skill unit not found for itemKey: ${input.itemKey}`, 'error');
        }
        if (input.exerciseId === undefined) {
          throw new ToolFailure('exerciseId is required when grading a skill itemKey', 'error');
        }
        exercise = unit.items.find((candidate) => candidate.id === input.exerciseId) ?? null;
        if (exercise === null) {
          throw new ToolFailure(`Exercise ${input.exerciseId} not found in unit ${unitId}`, 'error');
        }
        const ownMatch = snapshot.ownCourses(input.lang).find(({ course }) => unitId.startsWith(`own:${course.id}:`));
        if (ownMatch !== undefined) explainIn = ownMatch.course.explainIn;

        exerciseKind = exercise.type;
        resolvedExerciseId = exercise.id;
        const context: CheckContext = {
          lang: input.lang,
          knownForms,
          nudged: input.nudged,
          isBaseForm: content === null ? undefined : (word) => content.wordOf(word) !== null,
        };
        const read = readAnswer({ item: exercise, typed: input.answer, context });
        written = read.written;
        checkResult = read.result;
      } else if (input.exerciseId !== undefined) {
        exercise = await resolveBankOrOwnExercise({
          exerciseId: input.exerciseId,
          itemKey: input.itemKey,
          lang: input.lang,
          glossLang,
          snapshot,
          packs: ctx.packs,
        });
        if (exercise === null) {
          throw new ToolFailure(`Exercise not found: ${input.exerciseId}`, 'error');
        }
        exerciseKind = exercise.type;
        resolvedExerciseId = exercise.id;
        const context: CheckContext = {
          lang: input.lang,
          knownForms,
          nudged: input.nudged,
          isBaseForm: content === null ? undefined : (word) => content.wordOf(word) !== null,
        };
        const read = readAnswer({ item: exercise, typed: input.answer, context });
        written = read.written;
        checkResult = read.result;
      } else {
        const parsedKey = parseWordItemKey(input.itemKey);
        if (parsedKey === null || parsedKey.lang !== input.lang) {
          throw new ToolFailure(`Invalid or mismatched word itemKey: ${input.itemKey}`, 'error');
        }
        const recallTarget = buildRecallKeyForWord({
          parsedKey,
          snapshot,
          content,
          glossLang,
        });
        if (recallTarget === null) {
          throw new ToolFailure(`Word not found for itemKey: ${input.itemKey}`, 'error');
        }
        feedbackLang = recallTarget.targetLang;
        exerciseKind = parsedKey.direction === 'r' ? 'flip' : 'recall';
        resolvedExerciseId = null;

        if (parsedKey.direction === 'r' && input.selfRating !== undefined) {
          const verdict =
            input.selfRating === 'again'
              ? ({ kind: 'miss', errorTag: null } as const)
              : ({ kind: 'correct', slip: null } as const);
          checkResult = { kind: 'verdict', verdict, closest: recallTarget.key.lemma };
        } else {
          const targetContent =
            feedbackLang === input.lang ? content : await ctx.packs.getLanguageContent(feedbackLang);
          const recallKnownForms = targetContent?.knownForms ?? knownForms;
          checkResult = checkRecall(recallTarget.key, input.answer, {
            lang: feedbackLang,
            knownForms: recallKnownForms,
            nudged: input.nudged,
            isBaseForm: targetContent === null ? undefined : (word) => targetContent.wordOf(word) !== null,
          });
        }
      }

      if (checkResult.kind === 'nudge') {
        const reason = checkResult.reason;
        if (reason instanceof Object) {
          return {
            kind: 'nudge' as const,
            nudgeReason: 'other',
            nudgeMessage: reason.says[explainIn],
            verdict: null,
            spokenCorrect: null,
            expected: null,
            slip: null,
            errorTag: null,
            verifiedExplanation: null,
            srs: null,
          };
        }
        return {
          kind: 'nudge' as const,
          nudgeReason: reason,
          nudgeMessage: nudgeTextForReason(reason),
          verdict: null,
          spokenCorrect: null,
          expected: null,
          slip: null,
          errorTag: null,
          verifiedExplanation: null,
          srs: null,
        };
      }

      const { verdict, closest } = checkResult;
      const slip = verdict.kind === 'correct' ? verdict.slip : null;
      const errorTag = verdict.kind === 'miss' ? verdict.errorTag : null;
      const feedback = buildFeedback({
        result: checkResult,
        typed: written,
        lang: feedbackLang,
        explainIn,
        tags: allTags,
        unit,
        why: exercise?.why ?? null,
      });

      const tagSay = errorTag === null ? null : (allTags.get(errorTag)?.say[explainIn] ?? null);
      const itemWhy = exercise?.why?.[explainIn] ?? null;
      const ruleShort = unit?.rule.short[explainIn] ?? null;
      const verifiedExplanation = {
        frame: feedback.frame,
        say: feedback.say,
        tagSay,
        why: itemWhy,
        ruleShort,
        linkToRule: feedback.linkToRule,
      };

      const spokenCorrect =
        verdict.kind === 'correct'
          ? true
          : verdict.kind === 'miss'
            ? false
            : input.selfRating === 'good' || input.selfRating === 'easy';

      if (verdict.kind === 'not-checked' && input.selfRating === undefined) {
        return {
          kind: 'verdict' as const,
          nudgeReason: null,
          nudgeMessage: null,
          verdict: verdict.kind,
          spokenCorrect: null,
          expected: closest,
          slip,
          errorTag,
          verifiedExplanation,
          srs: null,
        };
      }

      const baseRating = rateAnswer({
        verdict,
        hintUsed: input.hintUsed,
        self: input.selfRating ?? null,
      });
      const rating: Rating =
        input.voiceMode &&
        !input.hintUsed &&
        input.selfRating === undefined &&
        verdict.kind === 'correct' &&
        (verdict.slip === 'mark' || verdict.slip === 'letter')
          ? 'good'
          : baseRating;

      const event: AnswerEvent = {
        kind: 'answer',
        id: randomUUID(),
        itemKey: input.itemKey,
        at: now,
        day: learningDay(now, input.timezoneOffsetMinutes),
        deviceId: auth.deviceId,
        exercise: exerciseKind,
        exerciseId: resolvedExerciseId,
        verdict: verdict.kind,
        rating,
        hintUsed: input.hintUsed,
        retry: input.retry,
      };
      if (errorTag !== null) event.errorTag = errorTag;

      const appended = await appendReviewsFor(ctx, {
        userId: auth.userId,
        deviceId: auth.deviceId,
        events: [event],
        now,
      });
      if (appended.outcome.state === 'account-full') {
        throw new ToolFailure('Could not record review: sync account storage limit reached', 'error');
      }
      if (appended.outcome.state !== 'applied' || appended.rejected.length > 0) {
        throw new ToolFailure('Could not record review event', 'error');
      }

      const card: Card | null = appended.cards.get(input.itemKey) ?? null;
      return {
        kind: 'verdict' as const,
        nudgeReason: null,
        nudgeMessage: null,
        verdict: verdict.kind,
        spokenCorrect,
        expected: closest,
        slip,
        errorTag,
        verifiedExplanation,
        srs: {
          rating,
          nextDueDay: card?.dueDay ?? null,
          stability: card?.stability ?? null,
          syncedSeq: appended.outcome.after,
        },
      };
        },
      ),
  );

  // 9. scene_start
  server.registerTool(
    'scene_start',
    {
      title: 'Start Roleplay Scene',
      description:
        'Load a grounded roleplay scene card with goals, partner persona, allowed facts, known lines, and up to 10 relevant due or weak words from the learner stack.',
      inputSchema: sceneStartInput,
      outputSchema: sceneStartOutput,
      annotations: { readOnlyHint: true, idempotentHint: true, destructiveHint: false, openWorldHint: false },
    },
    (args) =>
      runScopedTool(
        ctx,
        { name: 'scene_start', requiredScope: 'progress:read', outputSchema: sceneStartOutput },
        args,
        async (input) => {
      const auth = requireAuth(ctx);
      const now = ctx.now();
      const today = learningDay(now);
      const [coursePack, snapshot] = await Promise.all([
        ctx.packs.getCoursePack(input.lang),
        snapshotFor(ctx, auth.userId),
      ]);
      if (coursePack === null || coursePack.scenes.length === 0) {
        throw new ToolFailure(`No roleplay scenes available for language ${input.lang}`, 'error');
      }

      const scene =
        input.sceneId !== undefined
          ? (coursePack.scenes.find((candidate) => candidate.id === input.sceneId) ?? null)
          : (coursePack.scenes.find((candidate) => candidate.talk !== undefined) ?? coursePack.scenes[0] ?? null);
      if (scene === null) {
        throw new ToolFailure(`Scene not found: ${input.sceneId}`, 'error');
      }

      const explainIn: ExplainLang = input.explainIn ?? snapshot.personProfile()?.explainIn ?? 'en';
      const focusWords = snapshot.items
        .filter((item) => item.lang === input.lang)
        .map((item) => {
          const keys = candidateKeys(item);
          const cards = keys.flatMap((key) => {
            const found = snapshot.cards.get(key);
            return found !== undefined && found.status === 'active' ? [found] : [];
          });
          const primaryCard = cards.toSorted((a, b) => a.dueDay - b.dueDay)[0] ?? null;
          const isWeak = primaryCard?.lastRating === 'again';
          const isDue = primaryCard !== null && primaryCard.dueDay <= today;
          const itemKey =
            primaryCard?.itemKey ??
            (item.conceptId !== null
              ? conceptKey({ conceptId: item.conceptId, lang: input.lang, direction: 'p' })
              : wordKey({ lang: input.lang, lemma: item.lemma, glossLang: item.glossLang, direction: 'p' }));
          return {
            lemma: item.lemma,
            gloss: item.gloss,
            itemKey,
            due: isDue,
            rank: isWeak ? 0 : isDue ? 1 : 2,
            dueDay: primaryCard?.dueDay ?? Number.MAX_SAFE_INTEGER,
            addedAt: item.addedAt,
          };
        })
        .toSorted((a, b) => a.rank - b.rank || a.dueDay - b.dueDay || b.addedAt - a.addedAt)
        .slice(0, 10)
        .map(({ lemma, gloss, itemKey, due }) => ({ lemma, gloss, itemKey, due }));

      return {
        id: scene.id,
        lang: scene.lang,
        title: scene.title[explainIn],
        level: scene.level,
        setting: scene.setting[explainIn],
        partner: {
          name: scene.partner.name,
          who: scene.partner.who[explainIn],
          address: scene.partner.address,
        },
        goals: scene.goals.map((goal) => ({
          id: goal.id,
          say: goal.say[explainIn],
          model: goal.model,
          gloss: recordOfGloss(goal.gloss),
        })),
        talk:
          scene.talk === undefined
            ? null
            : {
                role: scene.talk.role,
                opening: scene.talk.opening,
                close: scene.talk.close,
                facts: scene.talk.facts,
                knows: scene.talk.knows ?? [],
                unknown: scene.talk.unknown,
                maxTurns: scene.talk.maxTurns,
              },
        focusWords,
      };
        },
      ),
  );

  // 10. scene_finish
  server.registerTool(
    'scene_finish',
    {
      title: 'Finish Roleplay Scene',
      description:
        'Deterministically verify completed scene goals against learner utterances without storing learner lines, check candidate vocabulary against the stack, and optionally save a summary note.',
      inputSchema: sceneFinishInput,
      outputSchema: sceneFinishOutput,
      annotations: { readOnlyHint: false, idempotentHint: false, destructiveHint: false, openWorldHint: false },
    },
    (args) =>
      runScopedTool(
        ctx,
        { name: 'scene_finish', requiredScope: 'practice:write', outputSchema: sceneFinishOutput },
        args,
        async (input) => {
      const auth = requireAuth(ctx);
      const now = ctx.now();
      const [coursePack, snapshot] = await Promise.all([
        ctx.packs.getCoursePack(input.lang),
        snapshotFor(ctx, auth.userId),
      ]);
      const scene = coursePack?.scenes.find((candidate) => candidate.id === input.sceneId) ?? null;
      if (scene === null) {
        throw new ToolFailure(`Scene not found: ${input.sceneId}`, 'error');
      }

      const explainIn: ExplainLang = snapshot.personProfile()?.explainIn ?? 'en';
      const goalsCompleted: z.output<typeof sceneFinishOutput>['goalsCompleted'] = [];
      const goalsRemaining: z.output<typeof sceneFinishOutput>['goalsRemaining'] = [];

      for (const goal of scene.goals) {
        const matched = goal.phrases.some((phrase) =>
          input.learnerLines.some((line) => phraseOccurs({ phrase, text: line, lang: input.lang })),
        );
        const summary = { id: goal.id, say: goal.say[explainIn], model: goal.model };
        if (matched) {
          goalsCompleted.push(summary);
        } else {
          goalsRemaining.push(summary);
        }
      }

      const stackLemmas = new Set(
        snapshot.items
          .filter((item) => item.lang === input.lang)
          .map((item) => listKey(item.lemma, input.lang)),
      );
      const suggestedStackAdds = (input.candidateWords ?? []).map((candidate) => ({
        lemma: candidate.lemma.trim(),
        gloss: candidate.gloss.trim(),
        context: candidate.context?.trim() || null,
        alreadyInStack: stackLemmas.has(listKey(candidate.lemma, input.lang)),
      }));

      let savedNoteId: string | null = null;
      let syncedSeq: number | null = null;

      if (input.saveSummaryNote && input.summaryText !== undefined && input.summaryText.trim() !== '') {
        const noteId = `mcp-scene-note:${randomUUID()}`;
        const row: DocumentRow = {
          id: noteId,
          kind: 'tutor-note',
          at: now,
          title: scene.title[explainIn],
          from: input.lang,
          to: explainIn,
          // Never store learnerLines; persist only the explicit summary text.
          body: toModelNoteBody({
            anchor: { kind: 'scene', lang: input.lang, sceneId: scene.id },
            question: scene.title[explainIn],
            text: input.summaryText.trim(),
            auth,
          }),
          model: auth.label,
        };
        const result = await upsertRowFor(ctx, {
          userId: auth.userId,
          deviceId: auth.deviceId,
          collection: 'documents',
          row,
          now,
        });
        syncedSeq = assertRowPushSucceeded(result, 'scene summary note');
        savedNoteId = noteId;
      }

      return {
        sceneId: scene.id,
        lang: input.lang,
        goalsCompleted,
        goalsRemaining,
        suggestedStackAdds,
        savedNoteId,
        syncedSeq,
      };
        },
      ),
  );

  // 11. course_validate
  server.registerTool(
    'course_validate',
    {
      title: 'Validate Own Course',
      description:
        'Validate an OwnCourse JSON payload against ownCourseSchema, the 60 KB limit, and Kenning deterministic exercise checker without saving.',
      inputSchema: courseValidateInput,
      outputSchema: courseValidateOutput,
      annotations: { readOnlyHint: true, idempotentHint: true, destructiveHint: false, openWorldHint: false },
    },
    (args) =>
      runScopedTool(
        ctx,
        { name: 'course_validate', requiredScope: 'courses:write', outputSchema: courseValidateOutput },
        args,
        async (input) => {
      const checked = await validateOwnCoursePayload(input.course);
      return {
        valid: checked.valid,
        bytes: checked.bytes,
        schemaErrors: checked.schemaErrors,
        faults: checked.faults,
        doubts: checked.doubts,
        summary: checked.summary,
      };
        },
      ),
  );

  // 12. course_save
  server.registerTool(
    'course_save',
    {
      title: 'Save Own Course',
      description:
        'Validate and save a custom OwnCourse to the learner synced shelf, optionally adding its vocabulary words to the practice stack.',
      inputSchema: courseSaveInput,
      outputSchema: courseSaveOutput,
      annotations: { readOnlyHint: false, idempotentHint: true, destructiveHint: false, openWorldHint: false },
    },
    (args) =>
      runScopedTool(
        ctx,
        { name: 'course_save', requiredScope: 'courses:write', outputSchema: courseSaveOutput },
        args,
        async (input) => {
      const auth = requireAuth(ctx);
      const now = ctx.now();
      const checked = await validateOwnCoursePayload(input.course);
      if (!checked.valid || checked.parsed === null) {
        const errorDetails = [
          ...checked.schemaErrors.map((err) => `${err.path || 'root'}: ${err.message}`),
          ...checked.faults.map((fault) => `${fault.partId}/${fault.itemId}: ${fault.message}`),
        ];
        throw new ToolFailure(`Course validation failed: ${errorDetails.slice(0, 10).join('; ')}`, 'error');
      }

      const course = checked.parsed;
      const origin: CourseOrigin = { from: 'made' };
      const doc: DocumentRow = {
        id: courseRowId(course.id),
        kind: OWN_COURSE_KIND,
        at: now,
        title: course.title,
        from: course.lang,
        to: course.explainIn,
        body: course,
        origin,
      };

      const refusal = courseRowRefusal(doc);
      if (refusal !== null) {
        throw new ToolFailure(`Course row refused: ${refusal}`, 'error');
      }

      const [snapshot, loadedLexicon] = await Promise.all([
        snapshotFor(ctx, auth.userId),
        ctx.packs.getLexicon(),
      ]);
      const existingCourse = snapshot.ownCourseById(course.id);
      const effectiveVersion =
        existingCourse === null ? course.version : Math.max(course.version, existingCourse.course.version + 1);

      const docResult = await upsertRowFor(ctx, {
        userId: auth.userId,
        deviceId: auth.deviceId,
        collection: 'documents',
        row: doc,
        now,
      });
      let syncedSeq = assertRowPushSucceeded(docResult, `course ${course.id}`);

      let stackWordsAdded = 0;
      if (input.addWordsToStack) {
        const seen = new Set<string>();
        const existingItems = new Map(snapshot.items.map((item) => [item.id, item] as const));

        for (const part of course.parts) {
          for (const entry of part.words) {
            const key = listKey(entry.word, course.lang);
            if (key === '' || seen.has(key)) continue;
            seen.add(key);

            const matches = loadedLexicon?.lexicon.words(entry.word, course.lang) ?? [];
            const matched = matchLexiconConcept(matches, entry.meaning, course.explainIn);
            const resolvedLemma =
              matched !== null && matched.headword === matched.word.lemma ? matched.word.lemma : entry.word.trim();
            const id = learnerItemId({
              lang: course.lang,
              lemma: resolvedLemma,
              glossLang: course.explainIn,
            });
            const existingItem = existingItems.get(id);

            const itemRow: LearnerItem = {
              id,
              lang: course.lang,
              lemma: resolvedLemma,
              glossLang: course.explainIn,
              gloss: entry.meaning.trim(),
              glossSource: matched !== null ? 'list' : 'own',
              conceptId: matched?.concept.id ?? null,
              source: 'tutor',
              entryId: existingItem?.entryId ?? null,
              context: existingItem?.context ?? null,
              contextGloss: existingItem?.contextGloss ?? null,
              contextForm: existingItem?.contextForm ?? null,
              addedAt: existingItem?.addedAt ?? now,
              lookups: existingItem !== undefined ? existingItem.lookups + 1 : 1,
              lastLookupAt: now,
            };

            const itemResult = await upsertRowFor(ctx, {
              userId: auth.userId,
              deviceId: auth.deviceId,
              collection: 'items',
              row: itemRow,
              now,
            });
            const itemSeq = assertRowPushSucceeded(itemResult, `course word ${resolvedLemma}`);
            if (itemSeq !== null) syncedSeq = itemSeq;
            stackWordsAdded += 1;
          }
        }
      }

      return {
        courseId: course.id,
        version: effectiveVersion,
        appPath: `/practice/own/${course.id}`,
        stackWordsAdded,
        syncedSeq,
      };
        },
      ),
  );
}

function buildWordStep({
  itemKey,
  isMeet,
  content,
  coursePack,
  snapshot,
  glossLang,
  explainIn,
  hiddenExercises,
  reason,
  voiceMode,
}: {
  itemKey: string;
  isMeet: boolean;
  content: LanguageContent | null;
  coursePack: CoursePack | null;
  snapshot: UserSnapshot;
  glossLang: Lang;
  explainIn: ExplainLang;
  hiddenExercises: ReadonlySet<string>;
  reason: string;
  voiceMode: boolean;
}): z.output<typeof lessonStepOutput> | null {
  if (content !== null) {
    const task = wordTask(itemKey, {
      content,
      setup: { glossLang },
      rows: snapshot.items,
      cardOf: (key) => snapshot.cards.get(key) ?? null,
      hidden: hiddenExercises,
    });
    if (task !== null) {
      if (task.kind === 'exercise') {
        const formatted = formatExercisePrompt({
          item: task.item,
          itemKey: task.recordKey,
          lang: content.lang,
          glossLang,
          explainIn,
          seed: `word-gap:${itemKey}`,
        });
        return {
          stepKind: 'exercise',
          itemKey: formatted.itemKey,
          exerciseId: formatted.id,
          type: formatted.type,
          prompt: formatted.prompt,
          sentence: formatted.sentence,
          cue: formatted.cue,
          lemma: formatted.lemma,
          slot: formatted.slot,
          options: formatted.options,
          chips: formatted.chips,
          situation: formatted.situation,
          before: formatted.before,
          answerCount: formatted.answerCount,
          ruleShort: null,
          ruleBody: null,
          contrast: null,
          teacherNote: null,
          reason,
          spokenHint: voiceMode ? spokenHintForStep('exercise', formatted.type) : null,
        };
      }
      if (task.kind === 'flip' || task.kind === 'recall') {
        const { word } = task;
        const parsedKey = parseWordItemKey(itemKey);
        const teacherNote =
          parsedKey?.conceptId !== null && parsedKey?.conceptId !== undefined
            ? wordTeacherNote(coursePack?.teacherNotes, parsedKey.conceptId, explainIn)
            : null;
        const displayLemma = word.article === null ? word.lemma : `${word.article} ${word.lemma}`;
        if (isMeet) {
          return {
            stepKind: 'word-meet',
            itemKey,
            exerciseId: null,
            type: 'meet',
            prompt: word.gloss?.text ?? '',
            sentence:
              word.context === null ? null : `${word.context.before}${word.context.form}${word.context.after}`,
            cue: word.hint,
            lemma: displayLemma,
            slot: null,
            options: null,
            chips: null,
            situation: null,
            before: null,
            answerCount: null,
            ruleShort: null,
            ruleBody: null,
            contrast: null,
            teacherNote,
            reason,
            spokenHint: voiceMode ? spokenHintForStep('word-meet', 'meet') : null,
          };
        }
        const isFlip = task.kind === 'flip';
        return {
          stepKind: 'word-recall',
          itemKey,
          exerciseId: null,
          type: isFlip ? 'flip' : 'recall',
          prompt: isFlip
            ? displayLemma
            : word.hint === null
              ? (word.gloss?.text ?? '')
              : `${word.gloss?.text ?? ''} (${word.hint})`,
          sentence: null,
          cue: isFlip ? null : word.hint,
          lemma: isFlip ? displayLemma : null,
          slot: null,
          options: null,
          chips: null,
          situation: null,
          before: null,
          answerCount: 1 + word.key.also.length,
          ruleShort: null,
          ruleBody: null,
          contrast: null,
          teacherNote,
          reason,
          spokenHint: voiceMode ? spokenHintForStep('word-recall', isFlip ? 'flip' : 'recall') : null,
        };
      }
    }
  }

  // Fallback when no content pack is loaded for this language, using the learner's own item row.
  const row = snapshot.items.find((candidate) => candidateKeys(candidate).includes(itemKey));
  if (row === undefined) return null;
  const isRecognise = itemKey.endsWith(':r');
  if (isMeet) {
    return {
      stepKind: 'word-meet',
      itemKey,
      exerciseId: null,
      type: 'meet',
      prompt: row.gloss,
      sentence: row.context,
      cue: null,
      lemma: row.lemma,
      slot: null,
      options: null,
      chips: null,
      situation: null,
      before: null,
      answerCount: null,
      ruleShort: null,
      ruleBody: null,
      contrast: null,
      teacherNote: null,
      reason,
      spokenHint: voiceMode ? spokenHintForStep('word-meet', 'meet') : null,
    };
  }
  return {
    stepKind: 'word-recall',
    itemKey,
    exerciseId: null,
    type: isRecognise ? 'flip' : 'recall',
    prompt: isRecognise ? row.lemma : row.gloss,
    sentence: null,
    cue: null,
    lemma: isRecognise ? row.lemma : null,
    slot: null,
    options: null,
    chips: null,
    situation: null,
    before: null,
    answerCount: 1,
    ruleShort: null,
    ruleBody: null,
    contrast: null,
    teacherNote: null,
    reason,
    spokenHint: voiceMode ? spokenHintForStep('word-recall', isRecognise ? 'flip' : 'recall') : null,
  };
}

function nudgeTextForReason(reason: 'empty' | 'near' | 'article' | 'synonym'): string {
  switch (reason) {
    case 'empty':
      return 'No answer was provided. Ask the learner to try once more.';
    case 'near':
      return 'Very close, only one character off. Give the learner a quick second try.';
    case 'article':
      return 'The noun is right, but ask for the exact grammatical article.';
    case 'synonym':
      return 'Close meaning, but a slightly different word is expected here. Try again.';
  }
}

///////////////////////////////////////////////////////////////////////////////
// Resources
///////////////////////////////////////////////////////////////////////////////

async function requireResourceScope(ctx: McpContext, scope: McpScope, resourceName: string): Promise<void> {
  if (ctx.mode !== 'authenticated') return;
  if (ctx.auth === null || !hasScope(ctx.auth.scopes, scope)) {
    if (ctx.auth !== null) {
      await auditFor(ctx, {
        userId: ctx.auth.userId,
        tokenId: ctx.auth.tokenId,
        toolName: `resource:${resourceName}`,
        outcome: 'denied',
      });
    }
    throw new McpError(ErrorCode.InvalidRequest, `Missing required scope: ${scope}`);
  }
}

function registerPublicResources(server: McpServer, ctx: McpContext): void {
  // kenning://courses/{lang}
  server.registerResource(
    'courses',
    new ResourceTemplate('kenning://courses/{lang}', {
      list: async () => {
        const langs = await ctx.packs.listAvailableLanguages();
        return {
          resources: langs.map((lang) => ({
            uri: `kenning://courses/${lang}`,
            name: `Kenning ${lang.toUpperCase()} Curriculum`,
            mimeType: 'application/json',
          })),
        };
      },
    }),
    {
      title: 'Language Curriculum',
      description: 'Built-in grammar units, roleplay scenes, and public shared courses for a language.',
      mimeType: 'application/json',
    },
    async (uri, variables) => {
      await requireResourceScope(ctx, 'curriculum:read', 'courses');
      const rawLang = singleTemplateVar(variables.lang);
      if (!isLang(rawLang)) {
        throw new McpError(ErrorCode.InvalidParams, `Unsupported language: ${rawLang}`);
      }
      const [pack, shared] = await Promise.all([
        ctx.packs.getCoursePack(rawLang),
        listPublicCoursesFor(ctx, { lang: rawLang }),
      ]);
      const payload = {
        lang: rawLang,
        units: (pack?.units ?? [])
          .toSorted((a, b) => a.order - b.order)
          .map((unit) => ({
            id: unit.id,
            order: unit.order,
            level: unit.level,
            title: unit.title,
            goal: unit.goal,
            shortRule: unit.rule.short,
            exerciseCount: unit.items.length,
          })),
        scenes: (pack?.scenes ?? []).map((scene) => ({
          id: scene.id,
          level: scene.level,
          title: scene.title,
          setting: scene.setting,
          hasTalk: scene.talk !== undefined,
        })),
        sharedCourses: shared,
      };
      return {
        contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(payload) }],
      };
    },
  );

  // kenning://unit/{lang}/{unitId}
  server.registerResource(
    'unit',
    new ResourceTemplate('kenning://unit/{lang}/{unitId}', { list: undefined }),
    {
      title: 'Grammar Unit',
      description: 'Verified grammar rule card, examples, contrast notes, teacher note, and error tags for one unit.',
      mimeType: 'application/json',
    },
    async (uri, variables) => {
      await requireResourceScope(ctx, 'curriculum:read', 'unit');
      const rawLang = singleTemplateVar(variables.lang);
      const unitId = singleTemplateVar(variables.unitId);
      if (!isLang(rawLang)) {
        throw new McpError(ErrorCode.InvalidParams, `Unsupported language: ${rawLang}`);
      }
      const pack = await ctx.packs.getCoursePack(rawLang);
      const unit = pack?.units.find((candidate) => candidate.id === unitId) ?? null;
      if (pack === null || unit === null) {
        throw new McpError(ErrorCode.InvalidParams, `Unit not found: ${rawLang}/${unitId}`);
      }
      const tagsMap = new Map(pack.tags.map((tag) => [tag.id, tag] as const));
      const payload = {
        id: unit.id,
        lang: unit.lang,
        order: unit.order,
        level: unit.level,
        title: unit.title,
        goal: unit.goal,
        rule: {
          en: formatUnitRule(unit, 'en', false),
          de: formatUnitRule(unit, 'de', false),
        },
        teacherNote: {
          en: unitTeacherNote(pack.teacherNotes, unit.id, 'en'),
          de: unitTeacherNote(pack.teacherNotes, unit.id, 'de'),
        },
        tags: unit.tags.flatMap((id) => {
          const found = tagsMap.get(id);
          return found === undefined ? [] : [{ id: found.id, say: found.say }];
        }),
        exerciseCount: unit.items.length,
      };
      return {
        contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(payload) }],
      };
    },
  );
}

function registerAuthenticatedResources(server: McpServer, ctx: McpContext): void {
  // kenning://profile
  server.registerResource(
    'profile',
    'kenning://profile',
    {
      title: 'Learner Profile',
      description: 'Active language, explanation language, language settings, and due summary for the authenticated learner.',
      mimeType: 'application/json',
    },
    async (uri) => {
      await requireResourceScope(ctx, 'progress:read', 'profile');
      const auth = requireAuth(ctx);
      const snapshot = await snapshotFor(ctx, auth.userId);
      const today = learningDay(ctx.now());
      const person = snapshot.personProfile();
      const activeLang = activeLangOf({ profiles: snapshot.profiles, items: snapshot.items });
      const activeCards = [...snapshot.cards.values()].filter((card) => card.status === 'active');

      const payload = {
        activeLang,
        explainIn: person?.explainIn ?? 'en',
        lookupsIn: person?.lookupsIn ?? true,
        languages: snapshot.profiles
          .filter((row) => row.kind === 'language')
          .map((row) => ({
            lang: row.id,
            glossLang: row.glossLang,
            size: row.size,
            source: row.source,
            startUnit: row.startUnit,
          })),
        dueWords: activeCards.filter((card) => card.kind === 'word' && card.dueDay <= today).length,
        dueSkills: activeCards.filter((card) => card.kind === 'skill' && card.dueDay <= today).length,
        stackWords: snapshot.items.length,
        ownCourses: snapshot.ownCourses().map(({ course }) => ({
          id: course.id,
          lang: course.lang,
          level: course.level,
          title: course.title,
          version: course.version,
        })),
      };
      return {
        contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(payload) }],
      };
    },
  );

  // kenning://stack/{lang}/due
  server.registerResource(
    'stack-due',
    new ResourceTemplate('kenning://stack/{lang}/due', {
      list: async () => {
        const langs = await ctx.packs.listAvailableLanguages();
        return {
          resources: langs.map((lang) => ({
            uri: `kenning://stack/${lang}/due`,
            name: `Due ${lang.toUpperCase()} Stack Words`,
            mimeType: 'application/json',
          })),
        };
      },
    }),
    {
      title: 'Due Vocabulary Stack',
      description: 'Words currently due for review in the authenticated learner practice stack for one language.',
      mimeType: 'application/json',
    },
    async (uri, variables) => {
      await requireResourceScope(ctx, 'progress:read', 'stack-due');
      const auth = requireAuth(ctx);
      const rawLang = singleTemplateVar(variables.lang);
      if (!isLang(rawLang)) {
        throw new McpError(ErrorCode.InvalidParams, `Unsupported language: ${rawLang}`);
      }
      const snapshot = await snapshotFor(ctx, auth.userId);
      const today = learningDay(ctx.now());
      const dueItems = snapshot.items
        .filter((item) => item.lang === rawLang)
        .flatMap((item) => {
          const dueCards = candidateKeys(item).flatMap((key) => {
            const card = snapshot.cards.get(key);
            return card !== undefined && card.status === 'active' && card.dueDay <= today ? [card] : [];
          });
          return dueCards.map((card) => ({
            lemma: item.lemma,
            gloss: item.gloss,
            itemKey: card.itemKey,
            dueDay: card.dueDay,
            stability: card.stability,
            reps: card.reps,
            lapses: card.lapses,
          }));
        })
        .toSorted((a, b) => a.dueDay - b.dueDay);

      const payload = { lang: rawLang, today, count: dueItems.length, items: dueItems };
      return {
        contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(payload) }],
      };
    },
  );
}

///////////////////////////////////////////////////////////////////////////////
// Prompts (Authenticated Mode)
///////////////////////////////////////////////////////////////////////////////

function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    'voice_lesson',
    {
      title: 'Voice Lesson',
      description: 'Run a spoken language practice lesson grounded in Kenning deterministic grading and verified rules.',
      argsSchema: {
        lang: langSchema.optional(),
        topic: z.string().max(80).optional(),
        minutes: z.string().max(10).optional(),
      },
    },
    async (args) => {
      const langHint = args.lang !== undefined ? ` for language "${args.lang}"` : '';
      const topicHint = args.topic !== undefined ? ` focusing on topic "${args.topic}"` : '';
      const minutesNum = args.minutes !== undefined ? Number(args.minutes) : NaN;
      const modeHint =
        args.topic !== undefined
          ? 'mode: "topic"'
          : Number.isFinite(minutesNum) && minutesNum <= 5
            ? 'mode: "short"'
            : 'mode: "today"';

      return {
        description: 'Voice lesson instructions for a live spoken Kenning practice session.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Start a live voice practice session${langHint}${topicHint}.`,
                'Follow these rules strictly:',
                '1. Keep every spoken turn to 1 or 2 short sentences.',
                '2. Wait for the learner to speak before revealing any answer.',
                `3. Call lesson_start once with voiceMode: true and ${modeHint} to load the lesson packet.`,
                '4. Grade every learner answer by calling lesson_submit with voiceMode: true.',
                '5. Never invent grammar rules or explanations outside the verified explanation returned by lesson_submit or course_get.',
              ].join('\n'),
            },
          },
        ],
      };
    },
  );

  server.registerPrompt(
    'voice_roleplay',
    {
      title: 'Voice Roleplay',
      description: 'Run an in-character A1/A2 spoken roleplay strictly grounded in a Kenning scene card.',
      argsSchema: {
        lang: langSchema.optional(),
        sceneId: z.string().max(120).optional(),
      },
    },
    async (args) => {
      const langNote = args.lang !== undefined ? `lang: "${args.lang}"` : 'the learner active language';
      const sceneNote = args.sceneId !== undefined ? ` and sceneId: "${args.sceneId}"` : '';
      return {
        description: 'Grounded in-character voice roleplay instructions.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Start a spoken roleplay using scene_start with ${langNote}${sceneNote}.`,
                'Follow these rules strictly:',
                '1. Open with the scene talk.opening line and stay strictly in character at A1/A2 register in 1 or 2 short sentences per turn.',
                '2. State only facts present in talk.facts or talk.knows. For anything outside those lists, reply with talk.unknown.',
                '3. Track the learner spoken lines without lecturing mid-scene unless the learner asks for help.',
                '4. When the conversation wraps up or reaches talk.maxTurns, close with talk.close and call scene_finish with the learner lines to check completed goals.',
                '5. Review suggestedStackAdds with the learner and ask for explicit permission before calling stack_add.',
              ].join('\n'),
            },
          },
        ],
      };
    },
  );

  server.registerPrompt(
    'vocab_sprint',
    {
      title: '3-Minute Vocab Sprint',
      description: 'Run a fast 3-minute spoken flashcard drill over due stack words or a chosen topic pack.',
      argsSchema: {
        lang: langSchema.optional(),
        topic: z.string().max(80).optional(),
      },
    },
    async (args) => {
      const modeCall =
        args.topic !== undefined
          ? `mode: "topic", topic: "${args.topic}"`
          : 'mode: "vocab"';
      const langPart = args.lang !== undefined ? `, lang: "${args.lang}"` : '';
      return {
        description: 'Rapid 3-minute spoken vocabulary drill instructions.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Run a rapid 3-minute spoken vocabulary sprint. Call lesson_start once with ${modeCall}${langPart}, voiceMode: true, and limit: 10.`,
                'Follow these rules:',
                '1. Prompt one word per turn in 1 short sentence and wait for the learner to respond.',
                '2. Call lesson_submit with voiceMode: true after each response so spaced repetition updates accurately.',
                '3. Keep feedback crisp: confirm right answers immediately, give the expected word on a miss, and move straight to the next item.',
                '4. After the sprint, give a 2-sentence recap of mastered and missed words.',
              ].join('\n'),
            },
          },
        ],
      };
    },
  );

  server.registerPrompt(
    'build_mini_course',
    {
      title: 'Build Custom Mini-Course',
      description: 'Interview the learner briefly, inspect progress, author a validated OwnCourse JSON, and save it to Kenning.',
      argsSchema: {
        lang: langSchema.optional(),
        topic: z.string().max(120).optional(),
      },
    },
    async (args) => {
      const langHint = args.lang !== undefined ? ` Target language: ${args.lang}.` : '';
      const topicHint = args.topic !== undefined ? ` Requested topic: ${args.topic}.` : '';
      return {
        description: 'Guided workflow for designing, validating, and saving a Kenning OwnCourse.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Help the learner build a custom Kenning mini-course.${langHint}${topicHint}`,
                'Follow these steps in order:',
                '1. Ask at most 2 short intake questions if the exact topic, goal, or CEFR level is not clear yet.',
                '2. Call learner_overview to inspect active language, explanation language, and recent weak error tags.',
                '3. Draft a strict OwnCourse JSON object (schema: 1, kind: "own-course", 16-char lowercase alphanumeric id, 1 to 4 parts, 8 to 16 exercises per part, concrete examples, mistake tags, and vocabulary words).',
                '4. Call course_validate and fix every schema error and exercise fault until valid is true.',
                '5. Call course_save with addWordsToStack: true, share the returned appPath, and offer to start Part 1 immediately via lesson_start(mode: "own-course").',
              ].join('\n'),
            },
          },
        ],
      };
    },
  );
}

/** Exported helper for server-side tests inspecting course pack access. */
export { coursePackOf };
