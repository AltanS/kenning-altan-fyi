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

/** No language of the app has a space before these. Three dots are left alone: they can stand for a word. */
const withoutSpaceBeforeMark = (text: string): string => text.replaceAll(/ +(?=[,!?]|\.(?!\.))/gu, '');

const withoutEndMark = (text: string): string => text.replace(/[.!?…\s]+$/u, '');

/** The answers of a gap without their own mark at the end, when the sentence goes on with one. Else a learner reads "musun??". */
function withOneMark(item: ItemDraft): ItemDraft {
  if (item.type !== 'gap' && item.type !== 'choose') return item;
  const sentence = withoutSpaceBeforeMark(item.sentence);
  if (!/___[.!?…]/u.test(sentence)) return { ...item, sentence };
  const wrong = item.wrong.map(({ answer, mistake }) => ({ answer: withoutEndMark(answer), mistake }));
  const other = item.other.map(({ answer, says }) => ({ answer: withoutEndMark(answer), says }));
  if (item.type === 'choose') return { ...item, sentence, answer: withoutEndMark(item.answer), wrong, other };
  return { ...item, sentence, answers: item.answers.map(withoutEndMark), wrong, other };
}

/** What code can put right in an exercise without asking: the ids of its mistakes, and spaces and marks. */
export function cleanItem(item: ItemDraft): ItemDraft {
  const wrong = item.wrong.map(({ answer, mistake }) => ({ answer, mistake: mistakeId(mistake) }));
  const before = item.before === null ? null : { ...item.before, text: withoutSpaceBeforeMark(item.before.text) };
  // A third "other" is not worth a ruling.
  return withOneMark({ ...item, before, wrong, other: item.other.slice(0, 2) });
}

const ID_LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/**
 * The id of an exercise: 6 letters and digits from a seed that is used once, such as the course, the run and the
 * place in the draft. From a seed and not from chance, so that a run that is read again gives the same course.
 */
export function newItemId(seed: string): string {
  let hash = 0x81_1c_9d_c5;
  for (const letter of seed) hash = Math.imul(hash ^ (letter.codePointAt(0) ?? 0), 0x01_00_01_93) >>> 0;
  return Array.from({ length: 6 }, (_, place) => ID_LETTERS.charAt(Math.floor(hash / ID_LETTERS.length ** place) % ID_LETTERS.length)).join('');
}

function storedItem(id: string, item: ItemDraft) {
  const { before, situation, meaning, why, wrong, other } = item;
  const seen = { id, before, situation, meaning, why, wrong, other };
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

/** What the stored file would refuse. */
export function formatFaults(item: ItemDraft): string[] {
  // The id of a draft is its place. The stored one is made later, so a sound one stands in here.
  const stored = ownItemSchema.safeParse(storedItem('aaaaaa', item));
  return stored.success ? [] : stored.error.issues.map((issue) => `"${issue.path.join('.')}" does not fit: ${issue.message}`);
}

/**
 * Every fault that code can see: what the stored file would refuse, and what the checker finds. In this order,
 * because the file bounds the work of the checker.
 */
export function itemFaults({ id, item, wish, mistakes }: { id: string; item: ItemDraft; wish: Pick<CourseWish, 'lang' | 'explainIn'>; mistakes: readonly string[] }): string[] {
  const faults = formatFaults(item);
  if (faults.length > 0) return faults;
  return faultsOf({ exercise: toExercise({ id, item, explainIn: wish.explainIn }), lang: wish.lang, mistakes });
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

/**
 * A text of the rule card with sound marks. Bars come in pairs and braces close: a text where they do not loses
 * that mark, because the screen would colour the wrong letters.
 */
export function withSoundMarks(text: string): string {
  const paired = (text.split('|').length - 1) % 2 === 0 ? text : text.replaceAll('|', '');
  const isClosed = !/[{}]/u.test(paired.replaceAll(/\{[^{}]*\}/gu, ''));
  return isClosed ? paired : paired.replaceAll(/[{}]/gu, '');
}

/** A text that is in the course language from end to end needs no braces, and the screen would show them. */
const withoutBraces = (text: string): string => withSoundMarks(text.replaceAll(/[{}]/gu, ''));

function soundRule({ short, body, table, examples, mixUp }: PartDraft['rule']): PartDraft['rule'] {
  const side = ({ target, meaning, says }: NonNullable<PartDraft['rule']['mixUp']>['one']) => ({ target: withoutBraces(target), meaning, says: withSoundMarks(says) });
  return {
    short: withSoundMarks(short),
    body: withSoundMarks(body),
    table: table === null ? null : { head: table.head.map(withSoundMarks), rows: table.rows.map((row) => row.map(withSoundMarks)) },
    examples: examples.map(({ target, meaning }) => ({ target: withoutBraces(target), meaning })),
    mixUp: mixUp === null ? null : { one: side(mixUp.one), other: side(mixUp.other) },
  };
}

function fits<Value>(schema: { safeParse: (value: Value) => { success: boolean } }, value: Value): boolean {
  return schema.safeParse(value).success;
}

/** Some models fill the list with a mistake that says "x" and that no exercise names. The card shows the list. */
function isMistakeSaid({ id, say }: PartDraft['mistakes'][number], items: readonly OwnItem[]): boolean {
  const isNamed = items.some((item) => item.wrong.some(({ mistake }) => mistake === mistakeId(id)));
  return isNamed || say.trim().split(/\s+/u).length > 2;
}

/** null when the part cannot be stored: too few exercises, or a rule that does not fit the file. */
export function toOwnPart({ number, title, goal, draft, items }: PartInput): OwnPart | null {
  const rule = soundRule(draft.rule);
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
    mistakes: draft.mistakes.filter((mistake) => isMistakeSaid(mistake, items)).slice(0, 8).map(({ id, say }) => ({ id: mistakeId(id), say: withSoundMarks(say.slice(0, 400)) })),
    words: draft.words.filter((word) => fits(ownWordSchema, word)).slice(0, 16),
    items: items.slice(0, ITEMS_PER_PART.max),
  };
  const read = ownPartSchema.safeParse(part);
  return read.success ? read.data : null;
}

/** null when there is none, or when it does not fit the file. */
export function toOwnDialogue(dialogue: PartDraft['dialogue']): OwnCourse['dialogue'] {
  if (dialogue === null) return null;
  const sound = { ...dialogue, lines: dialogue.lines.map((line) => Object.assign({}, line, { text: withoutBraces(line.text) })) };
  return fits(ownDialogueSchema, sound) ? sound : null;
}

export interface CourseInput {
  courseId: string;
  day: string;
  wish: Pick<CourseWish, 'lang' | 'explainIn'>;
  head: Pick<PlanDraft, 'title' | 'goal' | 'name' | 'level' | 'assumes' | 'notHere' | 'tags' | 'rough'>;
  parts: readonly OwnPart[];
  dialogue: OwnCourse['dialogue'];
  madeBy: Pick<OwnCourse['madeBy'], 'advanced' | 'fast' | 'how' | 'promptVersion'>;
  checked: OwnCourse['checked'];
}

function bytesOf(course: OwnCourse): number {
  return new TextEncoder().encode(JSON.stringify(course)).length;
}

/** What a course that is too large gives up, in this order: word lists, the last exercises, then the dialogue. */
function smaller(course: OwnCourse): OwnCourse | null {
  const { parts, checked } = course;
  if (parts.some((part) => part.words.length > 0)) return { ...course, parts: parts.map((part) => Object.assign({}, part, { words: [] })) };
  const longest = Math.max(...parts.map((part) => part.items.length));
  if (longest <= ITEMS_PER_PART.min) return course.dialogue === null ? null : { ...course, dialogue: null };
  const shorter = parts.map((part) => Object.assign({}, part, { items: part.items.slice(0, longest - 1) }));
  const lost = parts.reduce((sum, part, index) => sum + part.items.length - (shorter[index]?.items.length ?? 0), 0);
  return {
    ...course,
    parts: shorter,
    checked: { ...checked, solvedBlind: Math.max(0, checked.solvedBlind - lost), dropped: checked.dropped + lost },
  };
}

/** A mistake id that two parts share gets a number in the later one, with the wrong answers that name it. */
export function withOwnMistakeIds(parts: readonly OwnPart[]): OwnPart[] {
  const taken = new Set<string>();
  return parts.map((part) => {
    const renamed = new Map<string, string>();
    const mistakes = part.mistakes.map((mistake) => {
      let next = mistake.id;
      for (let number = 2; taken.has(next); number += 1) next = `${mistake.id.slice(0, 36)}-${number}`;
      taken.add(next);
      renamed.set(mistake.id, next);
      return Object.assign({}, mistake, { id: next });
    });
    const items = part.items.map((item) =>
      Object.assign({}, item, { wrong: item.wrong.map((entry) => ({ answer: entry.answer, mistake: renamed.get(entry.mistake) ?? entry.mistake })) }),
    );
    return Object.assign({}, part, { mistakes, items });
  });
}

/** The finished course, read through the schema of the stored file. null when it cannot be stored. */
export function buildCourse({ courseId, day, wish, head, parts, dialogue, madeBy, checked }: CourseInput): OwnCourse | null {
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
    tags: [...new Set(head.tags.map((tag) => tag.trim().toLowerCase().slice(0, 30)))].filter((tag) => tag !== '').slice(0, 6),
    notHere: head.notHere.trim().slice(0, 200),
    rough: head.rough,
    from: null,
    parts: withOwnMistakeIds(parts),
    dialogue,
    madeBy: { ...madeBy, day },
    checked,
  });
  return read.success ? fitCourse(read.data) : null;
}

/** The course within the bytes of one stored row, or null. */
export function fitCourse(whole: OwnCourse): OwnCourse | null {
  let course: OwnCourse | null = whole;
  while (course !== null && bytesOf(course) > OWN_COURSE_BYTES) course = smaller(course);
  return course;
}

/** 16 random letters and digits. */
export function newCourseId(random: () => number): string {
  return Array.from({ length: 16 }, () => ID_LETTERS.charAt(Math.floor(random() * ID_LETTERS.length))).join('');
}
