/** The misses of seven days, grouped by their rule. Pure over the log: no model chooses a topic. */
import type { TutorReading } from '#app/lib/ai/tutor/content';
import { WEEK, type ReadWeek, type WeekTopic } from '#app/lib/ai/tutor/contracts';
import { activeLangOf } from '#app/lib/tutor/own-words/active-lang';
import { langOfKey, recordedUnitId } from '#app/lib/tutor/plan/item-key';
import { liveEvents } from '#app/lib/tutor/schedule/fold';
import { poolOf } from '#app/lib/tutor/today/skills';
import { DAY_MS, learningDay, skillKey, type AnswerEvent, type ExerciseItem, type Unit } from '#app/lib/tutor/types';

interface Missed {
  unit: Unit;
  misses: number;
  /** Error tag to how often. */
  tags: Map<string, number>;
}

function missedUnits({ answers, units, home }: { answers: readonly AnswerEvent[]; units: readonly Unit[]; home: ReadonlyMap<string, string> }): Missed[] {
  const found = new Map<string, Missed>();
  for (const { itemKey, errorTag } of answers) {
    const unitId = (errorTag === undefined ? undefined : home.get(errorTag)) ?? recordedUnitId(itemKey);
    const unit = units.find(({ id }) => id === unitId);
    if (unit === undefined) continue;
    const entry = found.get(unit.id) ?? { unit, misses: 0, tags: new Map<string, number>() };
    entry.misses += 1;
    if (errorTag !== undefined) entry.tags.set(errorTag, (entry.tags.get(errorTag) ?? 0) + 1);
    found.set(unit.id, entry);
  }
  return [...found.values()].toSorted((a, b) => b.misses - a.misses || a.unit.order - b.unit.order);
}

const hasTag = (item: ExerciseItem, tag: string): boolean => 'wrong' in item && item.wrong.some((wrong) => wrong.tag === tag);

export function createReadWeek({ store, content }: TutorReading): ReadWeek {
  async function topicOf({ unit, misses, tags }: Missed, lang: Parameters<typeof skillKey>[0]): Promise<WeekTopic> {
    const [errorTag = null] = [...tags].toSorted((a, b) => b[1] - a[1]).map(([tag]) => tag);
    const pool = poolOf(unit.items, await store.reviews.forItem(skillKey(lang, unit.id)));
    const items = new Map(unit.items.map((item) => [item.id, item]));
    const isOfTag = (id: string): number => {
      const item = items.get(id);
      return errorTag !== null && item !== undefined && hasTag(item, errorTag) ? 0 : 1;
    };
    // The exercises of the tag first, and of those the ones that were seen least lately.
    const exerciseIds = pool
      .toSorted((a, b) => isOfTag(a.id) - isOfTag(b.id) || (a.lastSeen ?? 0) - (b.lastSeen ?? 0))
      .slice(0, WEEK.exercisesPerTopic)
      .map(({ id }) => id);
    return { unitId: unit.id, errorTag, misses, exerciseIds };
  }

  return async (now) => {
    const [profiles, items, events] = await Promise.all([
      store.rows.profile.list(),
      store.rows.items.list(),
      store.reviews.since(now - WEEK.days * DAY_MS),
    ]);
    const lang = activeLangOf({ profiles, items });
    if (lang === null) return null;
    const answers = liveEvents(events).filter(
      (event): event is AnswerEvent => event.kind === 'answer' && event.verdict === 'miss' && !event.retry && langOfKey(event.itemKey) === lang,
    );
    if (answers.length < WEEK.minMisses) return null;
    const { units, tags } = await content.units(lang);
    const missed = missedUnits({ answers, units, home: new Map(tags.map((tag) => [tag.id, tag.unit])) });
    const topics = await Promise.all(missed.slice(0, WEEK.maxTopics).map((entry) => topicOf(entry, lang)));
    return topics.length === 0 ? null : { week: Math.floor(learningDay(now) / WEEK.days), lang, topics };
  };
}
