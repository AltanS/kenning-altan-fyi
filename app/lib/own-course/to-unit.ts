/**
 * A part of an own course as a unit, so that the lesson screens of our own courses show it.
 *
 * An own course is written in ONE explanation language. The screens ask for English or German, so both get that
 * one text.
 */
import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import type { Both, Lang } from '#app/lib/lang';
import { expand } from '#app/lib/tutor/check/expand';
import { resolveAnswerMode } from '#app/lib/tutor/exercise/answer-mode';
import type { ErrorTag, ExerciseItem, Unit } from '#app/lib/tutor/types';
import type { OwnCourse, OwnItem, OwnPart } from './format';

export interface OwnUnit {
  unit: Unit;
  /** The named mistakes of the part, as the screens read the tags of a course. */
  tags: ErrorTag[];
}

/** The skill id of one part: `own:<course id>:<part id>`. */
export function ownUnitId(courseId: string, partId: string): string {
  return `own:${courseId}:${partId}`;
}

function both(text: string): Both {
  return { en: text, de: text };
}

function exerciseOf({ item, unitId, course }: { item: OwnItem; unitId: string; course: OwnCourse }): ExerciseItem {
  const { before } = item;
  const base = {
    // Without the part: an exercise keeps its id when the parts of a course change.
    id: `own:${course.id}:${item.id}`,
    other: item.other.map(({ answer, says }) => ({ answer, says: both(says) })),
    before: before === null ? undefined : { who: before.who, text: before.text, meaning: both(before.meaning) },
    gloss: { [course.explainIn]: item.meaning },
    wrong: item.wrong.map(({ answer, mistake }) => ({ answer, tag: `${unitId}:${mistake}` })),
    why: item.why === null ? undefined : both(item.why),
    situation: item.situation === null ? undefined : both(item.situation),
  };
  switch (item.type) {
    case 'choose':
      return { ...base, type: 'choose', sentence: item.sentence, cue: item.hint ?? undefined, accepted: [item.answers[0] ?? ''] };
    case 'gap':
      return { ...base, type: 'gap', sentence: item.sentence, cue: item.hint ?? undefined, accepted: item.answers };
    case 'order':
      return { ...base, type: 'order', tokens: item.chips, accepted: item.answers };
    case 'translate':
      return { ...base, type: 'translate', accepted: item.answers };
  }
}

/**
 * With a printed stem the learner types only the ending. When a named wrong answer is the hint itself or does not
 * begin with the stem, it could not be typed, and the field would tell that an ending is needed.
 */
function withField(exercise: ExerciseItem, lang: Lang): ExerciseItem {
  if (exercise.type !== 'gap') return exercise;
  const mode = resolveAnswerMode(exercise, lang);
  if (mode.mode === 'whole') return exercise;
  const stem = lowerCaseFor(mode.stem, lang);
  const goesOn = (text: string): boolean => text.length > stem.length && lowerCaseFor(text, lang).startsWith(stem);
  const isTypable = exercise.wrong.flatMap((entry) => expand(entry.answer, lang)).every(goesOn);
  return isTypable ? exercise : { ...exercise, whole: true };
}

export function toUnit(course: OwnCourse, part: OwnPart): OwnUnit {
  const gloss = (text: string) => ({ [course.explainIn]: text });
  const at = course.parts.findIndex((entry) => entry.id === part.id);
  const id = ownUnitId(course.id, part.id);
  const { rule } = part;
  const side = ({ target, meaning, says }: NonNullable<OwnPart['rule']['mixUp']>['one']) => ({ target, gloss: gloss(meaning), says: both(says) });
  const tags = part.mistakes.map((mistake) => ({ id: `${id}:${mistake.id}`, unit: id, say: both(mistake.say) }));
  return {
    tags,
    unit: {
      schema: 1,
      id,
      lang: course.lang,
      order: at + 1,
      level: course.level,
      title: both(part.title),
      goal: both(part.goal),
      requires: course.parts.slice(0, at).map((earlier) => ownUnitId(course.id, earlier.id)),
      rule: {
        short: both(rule.short),
        body: both(rule.body),
        table: rule.table === null ? undefined : { head: rule.table.head.map(both), rows: rule.table.rows },
        examples: rule.examples.map(({ target, meaning }) => ({ target, gloss: gloss(meaning) })),
        contrast: {},
        mix: rule.mixUp === null ? undefined : [side(rule.mixUp.one), side(rule.mixUp.other)],
      },
      tags: tags.map((tag) => tag.id),
      vocab: [],
      items: part.items.map((item) => withField(exerciseOf({ item, unitId: id, course }), course.lang)),
      // One model solved them, so not "blind2", which means two families. And only when it solved every one.
      checks: course.checked.solvedBlind === course.parts.reduce((sum, entry) => sum + entry.items.length, 0) ? ['schema', 'keys', 'solved-once'] : ['schema', 'keys'],
    },
  };
}
