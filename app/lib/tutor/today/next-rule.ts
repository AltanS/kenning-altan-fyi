/** Which rule may be the new one of the day: the next unit of our course, or the next part of an own course. Pure. */
import type { Lang } from '#app/lib/lang';
import { groupBy } from '#app/lib/page/group-by';
import { ownPartOf } from '#app/lib/tutor/plan/item-key';
import { unitGate } from '#app/lib/tutor/plan/unit-gate';
import { skillKey, type Card, type Unit } from '#app/lib/tutor/types';

export interface NextRuleInput {
  lang: Lang;
  /** Our course in its order, and the unit it was started from. null for a learner who is not in it. */
  course: { units: readonly Unit[]; startUnit: string | null } | null;
  /** The parts of all own courses, each course in its order. */
  ownUnits: readonly Unit[];
  /** Without answers from the future: they open and block nothing. */
  cards: ReadonlyMap<string, Card>;
  /** Skills without an exercise that can be asked. */
  empty: ReadonlySet<string>;
}

interface Track {
  /** The day it was practised last. null when it was never begun. */
  lastDay: number | null;
  next: string | null;
}

function trackOf({ units, startAt, input }: { units: readonly Unit[]; startAt: number; input: NextRuleInput }): Track {
  const { lang, cards, empty } = input;
  const order = units.map((unit) => skillKey(lang, unit.id));
  const requires = new Map(units.map((unit, index) => [order[index] ?? '', unit.requires.map((id) => skillKey(lang, id))]));
  const days = order.flatMap((itemKey) => cards.get(itemKey)?.lastDay ?? []);
  return { lastDay: days.length === 0 ? null : Math.max(...days), next: unitGate({ order, requires, cards, startAt, empty }) };
}

/** Each own course by itself, with the part it was begun with. A course that was not begun offers nothing. */
function ownTracks(input: NextRuleInput): Track[] {
  const byCourse = groupBy(input.ownUnits, (unit) => ownPartOf(unit.id)?.courseId ?? '');
  return [...byCourse.values()].flatMap((units) => {
    const startAt = units.findIndex((unit) => input.cards.has(skillKey(input.lang, unit.id)));
    return startAt < 0 ? [] : [trackOf({ units, startAt, input })];
  });
}

/**
 * An own course goes first when it was practised later than ours. On the same day too: the plan of a day holds rules of
 * our course almost always, and an own part is there because the learner wanted it. While it has no part to give, our
 * course goes on.
 */
export function nextRule(input: NextRuleInput): string | null {
  const { course } = input;
  const startAt = Math.max(0, course?.units.findIndex((unit) => unit.id === course.startUnit) ?? 0);
  const ours = course === null ? null : trackOf({ units: course.units, startAt, input });
  const lastOfOurs = ours?.lastDay ?? Number.NEGATIVE_INFINITY;
  const own = ownTracks(input)
    .filter(({ lastDay }) => lastDay !== null && lastDay >= lastOfOurs)
    .toSorted((a, b) => (b.lastDay ?? 0) - (a.lastDay ?? 0));
  return own.find(({ next }) => next !== null)?.next ?? ours?.next ?? null;
}
