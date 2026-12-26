/** The course as the planner sees it: one Skill per unit, with its weak spots and its exercise pool. */
import type { Lang } from '#app/lib/lang';
import { liveEvents } from '#app/lib/tutor/schedule/fold';
import { skillKey, type Card, type ExerciseItem, type PoolItem, type ReviewEvent, type Skill, type Unit, type ErrorTag } from '#app/lib/tutor/types';

const HEAT_DAYS = 14;
const HEAT_DECAY = 0.8;

/** Heat per unit id: every first miss of two weeks, older ones weighing less, at the home of its tag. */
export function heatByUnit({ events, tags, today }: { events: readonly ReviewEvent[]; tags: readonly ErrorTag[]; today: number }): Map<string, number> {
  const home = new Map(tags.map((tag) => [tag.id, tag.unit]));
  const heat = new Map<string, number>();
  for (const event of liveEvents(events)) {
    if (event.kind !== 'answer' || event.retry || event.errorTag === undefined) continue;
    const unitId = home.get(event.errorTag);
    const age = today - event.day;
    if (unitId === undefined || age >= HEAT_DAYS) continue;
    heat.set(unitId, (heat.get(unitId) ?? 0) + HEAT_DECAY ** Math.max(0, age));
  }
  return heat;
}

/** The last day each exercise was answered. */
export function lastSeenDays(events: readonly ReviewEvent[]): Map<string, number> {
  const seen = new Map<string, number>();
  for (const event of liveEvents(events)) {
    if (event.kind === 'answer' && event.exerciseId !== null) seen.set(event.exerciseId, Math.max(event.day, seen.get(event.exerciseId) ?? event.day));
  }
  return seen;
}

export function poolOf(items: readonly ExerciseItem[], events: readonly ReviewEvent[]): PoolItem[] {
  const live = liveEvents(events);
  // "This is not right" takes one broken exercise out, on every device.
  const hidden = new Set(live.flatMap((event) => (event.kind === 'hide' ? [event.ref] : [])));
  const seen = lastSeenDays(live);
  return items.filter((item) => !hidden.has(item.id)).map((item) => ({ id: item.id, type: item.type, lastSeen: seen.get(item.id) ?? null }));
}

export interface SkillsInput {
  lang: Lang;
  units: readonly Unit[];
  cards: ReadonlyMap<string, Card>;
  heat: ReadonlyMap<string, number>;
  eventsOf: (itemKey: string) => Promise<ReviewEvent[]>;
}

export async function courseSkills({ lang, units, cards, heat, eventsOf }: SkillsInput): Promise<Map<string, Skill>> {
  const skills = await Promise.all(
    units.map(async (unit): Promise<Skill> => {
      const itemKey = skillKey(lang, unit.id);
      const card = cards.get(itemKey);
      return {
        itemKey,
        reps: card?.reps ?? 0,
        introduced: card !== undefined && card.status === 'active',
        heat: heat.get(unit.id) ?? 0,
        pool: poolOf(unit.items, await eventsOf(itemKey)),
      };
    }),
  );
  return new Map(skills.map((skill) => [skill.itemKey, skill]));
}
