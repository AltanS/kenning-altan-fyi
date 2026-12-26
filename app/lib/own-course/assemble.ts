/**
 * From what a model wrote to what is stored. A text that does not fit the stored file costs the piece it is in:
 * an exercise, a table, the dialogue. A rule that does not fit costs the part.
 */
import { faultsOf, toExercise } from './check';
import type { ItemDraft, PartDraft, PlanDraft } from './draft';
import {
  ITEMS_PER_PART,
  OWN_COURSE_BYTES,
  OWN_COURSE_KIND,
  ownCourseSchema,
  ownDialogueSchema,
  ownItemSchema,
  ownMixUpSchema,
  ownPartSchema,
  ownTableSchema,
  ownWordSchema,
  type OwnCourse,
  type OwnItem,
  type OwnPart,
} from './format';
import type { CourseWish } from './prompts';

/** A mistake id as the stored file takes it. Models write "Wrong tense" or "wrong_tense". */
export function mistakeId(id: string): string {
  const clean = id.toLowerCase().replaceAll(/[^a-z0-9.-]+/gu, '-').replace(/^[.-]+/u, '').slice(0, 40);
  return clean === '' ? 'mistake' : clean;
}

/** The exercise with the ids of its mistakes in their stored form. */
export function withCleanIds(item: ItemDraft): ItemDraft {
  return { ...item, wrong: item.wrong.map(({ answer, mistake }) => ({ answer, mistake: mistakeId(mistake) })) };
}

function storedItem(id: string, item: ItemDraft) {
  const { situation, meaning, why, wrong } = item;
  const seen = { id, situation, meaning, why, wrong };
  switch (item.type) {
    case 'choose':
      return { ...seen, type: item.type, sentence: item.sentence, hint: item.hint, answers: [item.answer] };
    case 'gap':
      return { ...seen, type: item.type, sentence: item.sentence, hint: item.hint, answers: item.answers };
    case 'order':
      return { ...seen, type: item.type, chips: item.chips, answers: item.answers };
    case 'translate':
      return { ...seen, type: item.type, answers: item.answers };
  }
}

/** Every fault that code can see: what the checker finds, and what the stored file would refuse. */
export function itemFaults({ id, item, wish, mistakes }: { id: string; item: ItemDraft; wish: Pick<CourseWish, 'lang' | 'explainIn'>; mistakes: readonly string[] }): string[] {
  const faults = faultsOf({ exercise: toExercise({ id, item, explainIn: wish.explainIn }), lang: wish.lang, mistakes });
  const stored = ownItemSchema.safeParse(storedItem(id, item));
  if (stored.success) return faults;
  return [...faults, ...stored.error.issues.map((issue) => `"${issue.path.join('.')}" does not fit: ${issue.message}`)];
}

export function toOwnItem(id: string, item: ItemDraft): OwnItem {
  return ownItemSchema.parse(storedItem(id, item));
}

export interface PartInput {
  number: number;
  title: string;
  goal: string;
  draft: PartDraft;
  /** The exercises that passed every check, in their order. */
  items: readonly OwnItem[];
}

function fits<Value>(schema: { safeParse: (value: Value) => { success: boolean } }, value: Value): boolean {
  return schema.safeParse(value).success;
}

/** null when the part cannot be stored: too few exercises, or a rule that does not fit the file. */
export function toOwnPart({ number, title, goal, draft, items }: PartInput): OwnPart | null {
  const { rule, dialogue } = draft;
  const table = rule.table === null ? null : { head: rule.table.head, rows: rule.table.rows.slice(0, 10) };
  const part = {
    id: `p${number}`,
    title: title.trim().slice(0, 80),
    goal: goal.trim().slice(0, 200),
    rule: {
      short: rule.short,
      body: rule.body,
      table: fits(ownTableSchema, table) ? table : null,
      examples: rule.examples.slice(0, 6),
      mixUp: fits(ownMixUpSchema, rule.mixUp) ? rule.mixUp : null,
    },
    mistakes: draft.mistakes.slice(0, 8).map(({ id, say }) => ({ id: mistakeId(id), say: say.slice(0, 400) })),
    words: draft.words.filter((word) => fits(ownWordSchema, word)).slice(0, 16),
    items: items.slice(0, ITEMS_PER_PART.max),
    dialogue: dialogue !== null && fits(ownDialogueSchema, dialogue) ? dialogue : null,
  };
  const read = ownPartSchema.safeParse(part);
  return read.success ? read.data : null;
}

export interface CourseInput {
  courseId: string;
  day: string;
  wish: Pick<CourseWish, 'lang' | 'explainIn'>;
  head: Pick<PlanDraft, 'title' | 'goal' | 'name' | 'level' | 'assumes'>;
  parts: readonly OwnPart[];
  madeBy: { advanced: string; fast: string | null; promptVersion: number };
  checked: { solvedBlind: number; changed: number; dropped: number };
}

function bytesOf(course: OwnCourse): number {
  return new TextEncoder().encode(JSON.stringify(course)).length;
}

/** What a course that is too large gives up, in this order: dialogues, word lists, then the last exercises. */
function smaller(course: OwnCourse): OwnCourse | null {
  const { parts } = course;
  if (parts.some((part) => part.dialogue !== null)) return { ...course, parts: parts.map((part) => Object.assign({}, part, { dialogue: null })) };
  if (parts.some((part) => part.words.length > 0)) return { ...course, parts: parts.map((part) => Object.assign({}, part, { words: [] })) };
  const longest = Math.max(...parts.map((part) => part.items.length));
  if (longest <= ITEMS_PER_PART.min) return null;
  return { ...course, parts: parts.map((part) => Object.assign({}, part, { items: part.items.slice(0, longest - 1) })) };
}

/** The finished course, read through the schema of the stored file. null when it cannot be stored. */
export function buildCourse({ courseId, day, wish, head, parts, madeBy, checked }: CourseInput): OwnCourse | null {
  const read = ownCourseSchema.safeParse({
    schema: 1,
    kind: OWN_COURSE_KIND,
    id: courseId,
    version: 1,
    lang: wish.lang,
    explainIn: wish.explainIn,
    level: head.level,
    title: head.title.trim().slice(0, 80),
    goal: head.goal.trim().slice(0, 200),
    name: head.name.trim().slice(0, 120),
    assumes: head.assumes.filter((line) => line.trim() !== '').slice(0, 5).map((line) => line.trim().slice(0, 160)),
    parts,
    madeBy: { ...madeBy, day },
    checked: { ...checked, readBy: null },
  });
  return read.success ? fitCourse(read.data) : null;
}

/** The course within the bytes of one stored row, or null. */
export function fitCourse(whole: OwnCourse): OwnCourse | null {
  let course: OwnCourse | null = whole;
  while (course !== null && bytesOf(course) > OWN_COURSE_BYTES) course = smaller(course);
  return course;
}

const ID_LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** 16 random letters and digits. */
export function newCourseId(random: () => number): string {
  return Array.from({ length: 16 }, () => ID_LETTERS.charAt(Math.floor(random() * ID_LETTERS.length))).join('');
}
