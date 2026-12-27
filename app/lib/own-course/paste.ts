/**
 * The way without an account at a provider: the reader takes the prompt to any chat and brings the answer back.
 * The same checks as in a run, but no second reader, so `solvedBlind` is 0.
 */
import { z } from 'zod';

import { buildCourse, itemFaults, mistakeId, newItemId, toOwnDialogue, toOwnItem, toOwnPart, withCleanIds } from './assemble';
import { itemDraft, partDraft, planDraft } from './draft';
import type { OwnCourse, OwnPart } from './format';
import { PROMPT_VERSION, type CourseWish } from './prompts';
import { PASTED_WRITER } from './writers';

export { wholePrompt as pastePrompt } from './prompts';

/** Chats leave out what is null. */
const pastedItem = z.preprocess((value) => {
  const item = z.looseObject({}).safeParse(value);
  if (!item.success) return value;
  return { before: null, situation: null, why: null, wrong: [], other: [], ...(item.data.type === 'gap' || item.data.type === 'choose' ? { hint: null } : null), ...item.data };
}, itemDraft);

const pastedPart = partDraft.pick({ rule: true, mistakes: true }).strip().extend({
  title: z.string(),
  goal: z.string(),
  words: z.array(z.object({ word: z.string(), meaning: z.string() })).catch([]),
  /** Read one by one: a broken exercise costs itself, not the course. */
  items: z.array(pastedItem.nullable().catch(null)),
  dialogue: z
    .object({ title: z.string(), setting: z.string(), lines: z.array(z.object({ who: z.string(), text: z.string(), meaning: z.string() })) })
    .nullable()
    .catch(null),
});

const pastedCourse = planDraft.pick({ title: true, goal: true, name: true, level: true }).strip().extend({
  assumes: z.array(z.string()).catch([]),
  notHere: z.string().catch(''),
  tags: z.array(z.string()).catch([]),
  rough: z.boolean().catch(false),
  parts: z.array(pastedPart).min(1),
});

/** Where the object that starts at `from` ends, or -1. Braces inside a text do not count. */
function endOfObject(text: string, from: number): number {
  let depth = 0;
  let isInText = false;
  for (let at = from; at < text.length; at += 1) {
    const letter = text[at];
    if (isInText) {
      if (letter === '\\') at += 1;
      else if (letter === '"') isInText = false;
      continue;
    }
    if (letter === '"') isInText = true;
    if (letter === '{') depth += 1;
    if (letter === '}') depth -= 1;
    if (depth === 0) return at;
  }
  return -1;
}

function readJson(text: string): z.infer<typeof pastedCourse> | null {
  try {
    const read = pastedCourse.safeParse(JSON.parse(text.normalize('NFC')));
    return read.success ? read.data : null;
  } catch {
    return null;
  }
}

/** The first object in the text that reads as a course. A chat puts words and code fences around it. */
function findCourse(text: string): z.infer<typeof pastedCourse> | null {
  for (let from = text.indexOf('{'); from !== -1; ) {
    const end = endOfObject(text, from);
    if (end === -1) return null;
    const found = readJson(text.slice(from, end + 1));
    if (found !== null) return found;
    from = text.indexOf('{', end + 1);
  }
  return null;
}

export type Pasted = { ok: true; course: OwnCourse } | { ok: false; problem: 'unreadable' | 'part-failed' };

export function readPasted(text: string, { wish, courseId, day }: { wish: Pick<CourseWish, 'lang' | 'explainIn'>; courseId: string; day: string }): Pasted {
  const found = findCourse(text);
  if (found === null) return { ok: false, problem: 'unreadable' };
  const parts: OwnPart[] = [];
  let dropped = 0;
  for (const [index, draft] of found.parts.slice(0, 4).entries()) {
    const mistakes = draft.mistakes.map((mistake) => mistakeId(mistake.id));
    const written = draft.items.flatMap((item) => (item === null ? [] : [withCleanIds(item)]));
    const kept = written.flatMap((item, place) => {
      const id = `${index + 1}.${String(place + 1).padStart(2, '0')}`;
      return itemFaults({ id, item, wish, mistakes }).length === 0 ? [toOwnItem(newItemId(`${courseId}:${id}`), item)] : [];
    });
    const part = toOwnPart({ number: index + 1, title: draft.title, goal: draft.goal, draft: { ...draft, items: written }, items: kept });
    if (part === null) return { ok: false, problem: 'part-failed' };
    dropped += draft.items.length - part.items.length;
    parts.push(part);
  }
  const course = buildCourse({
    courseId,
    day,
    wish,
    head: found,
    parts,
    dialogue: found.parts.map((draft) => toOwnDialogue(draft.dialogue)).findLast((dialogue) => dialogue !== null) ?? null,
    madeBy: { advanced: PASTED_WRITER, fast: null, how: 'paste', promptVersion: PROMPT_VERSION },
    checked: { solvedBlind: 0, changed: 0, dropped, checks: ['code'], keptAgainst: 0, unfinished: [] },
  });
  return course === null ? { ok: false, problem: 'unreadable' } : { ok: true, course };
}
