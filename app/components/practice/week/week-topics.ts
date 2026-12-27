/** The lesson of the week as the page needs it: which rules, which exercises, and how each of them went. */
import type { WeekLesson } from '#app/lib/ai/tutor/contracts';
import type { Store } from '#app/lib/store/ports';
import { secondsOf } from '#app/lib/tutor/plan/plan-session';
import { skillKey, type ExerciseItem, type Step, type Unit } from '#app/lib/tutor/types';
import { unitsOf, withOwnCourses, type LanguageContent } from '../content/language-content';
import { readOwnCourses, type OwnCourses } from '../own/own-courses';
import type { Entry } from '../session/task';
import type { WrittenLine } from '../session/written-line';

export interface TopicOfWeek {
  unit: Unit;
  misses: number;
  items: ExerciseItem[];
}

export interface Week {
  /** The learning week. The line in the plan is closed for this one only. */
  week: number;
  topics: TopicOfWeek[];
}

/** null when nothing is left to practise: a course was deleted, or every exercise was taken out. */
export function weekOf(lesson: WeekLesson, units: readonly Unit[]): Week | null {
  const topics = lesson.topics.flatMap(({ unitId, misses, exerciseIds }) => {
    const unit = units.find(({ id }) => id === unitId);
    const items = exerciseIds.flatMap((id) => unit?.items.find((item) => item.id === id) ?? []);
    return unit === undefined || items.length === 0 ? [] : [{ unit, misses, items }];
  });
  return topics.length === 0 ? null : { week: lesson.week, topics };
}

export interface WeekPage extends Week {
  isClosed: boolean;
  own: OwnCourses;
}

export interface WeekInput {
  store: Store;
  readWeek: (now: number) => Promise<WeekLesson | null>;
  content: LanguageContent;
  now: number;
}

/** null: the week had too few misses. */
export async function readWeekPage({ store, readWeek, content, now }: WeekInput): Promise<WeekPage | null> {
  const lesson = await readWeek(now);
  if (lesson === null || lesson.lang !== content.lang) return null;
  const [own, closed] = await Promise.all([readOwnCourses(store, content.lang), store.kv.get('weekLessonClosed')]);
  const week = weekOf(lesson, unitsOf(withOwnCourses(content, own)));
  return week === null ? null : { ...week, own, isClosed: closed === week.week };
}

export const keyOf = ({ unit }: Pick<TopicOfWeek, 'unit'>): string => skillKey(unit.lang, unit.id);

const lineOf = ({ id, task, reason }: Pick<Entry, 'id' | 'task' | 'reason'>): Entry => ({
  id,
  task,
  reason,
  step: null,
  isRepeat: false,
});

/** Each rule in short, and its exercises after it. */
export function weekEntries({ topics }: Pick<Week, 'topics'>): Entry[] {
  return topics.flatMap((topic, index) => {
    const { unit, items } = topic;
    const id = `w${index}`;
    const recordKey = keyOf(topic);
    return [
      lineOf({ id, task: { kind: 'topic', unit, n: index + 1, total: topics.length }, reason: null }),
      ...items.map((item) =>
        lineOf({
          id: `${id}:${item.id}`,
          task: { kind: 'exercise', item, recordKey, unit, word: null },
          reason: { kind: 'week' },
        }),
      ),
    ];
  });
}

export interface WeekFacts {
  count: number;
  minutes: number;
}

export function weekFacts({ topics }: Pick<Week, 'topics'>): WeekFacts {
  const steps = topics.flatMap((topic) =>
    topic.items.map(({ id }): Step => ({ kind: 'exercise', itemKey: keyOf(topic), exerciseId: id, why: 'weak-spot' })),
  );
  return { count: steps.length, minutes: Math.ceil(secondsOf(steps) / 60) };
}

export interface TopicResult {
  unit: Unit;
  right: number;
  total: number;
}

export interface WeekResults {
  better: TopicResult[];
  still: TopicResult[];
}

/** The first try of each exercise counts. One that was taken out on the way counts for nothing. */
export function weekResults(topics: readonly TopicOfWeek[], lines: readonly WrittenLine[]): WeekResults {
  const results = topics.flatMap((topic) => {
    const tries = lines.filter(({ itemKey, status }) => itemKey === keyOf(topic) && status !== 'repeat');
    const right = tries.filter(({ status }) => status !== 'missed').length;
    return tries.length === 0 ? [] : [{ unit: topic.unit, right, total: tries.length }];
  });
  return {
    better: results.filter(({ right, total }) => right === total),
    still: results.filter(({ right, total }) => right < total),
  };
}
