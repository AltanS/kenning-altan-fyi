/**
 * What the tutor knows about the learner, as short lines. Never a name, an address, a note or a typed answer: the
 * review log holds none of them, and nothing else of the device is read here.
 */
import { anchorLines } from '#app/lib/ai/tutor/anchor-facts';
import type { TutorReading } from '#app/lib/ai/tutor/content';
import type { ContextLine, ReadLearnerCard, ReadWeek, TutorLevel } from '#app/lib/ai/tutor/contracts';
import { readExplainLang } from '#app/lib/ai/tutor/content';
import { unmarked } from '#app/lib/ai/tutor/marked-text';
import type { Lang } from '#app/lib/lang';
import type { LearnerItem } from '#app/lib/store/ports';
import { candidateKeys } from '#app/lib/tutor/own-words/recall-items';
import { liveEvents } from '#app/lib/tutor/schedule/fold';
import { DAY_MS, learningDay, skillKey, type Card, type ReviewEvent, type Unit } from '#app/lib/tutor/types';

const WEIGHT = { anchor: 100, level: 90, miss: 70, course: 60, word: 40 } as const;
const MISS_DAYS = 14;
const MOST_TAGS = 3;
const MOST_WORDS = 12;
const WEEK_DAYS = 7;
/** More than any learner has due. */
const ALL_DUE = 100_000;

/** For examples only. Said shorter, a model puts the word into its own explanation: "so sen add -de". */
const ADDRESS = {
  de: ' An example that speaks to a person uses "du".',
  es: ' An example that speaks to a person is informal, and leaves out "tú" as a native speaker does.',
  tr: ' An example that speaks to a person is informal, and leaves out "sen" as a native speaker does.',
  en: '',
} as const satisfies Record<Lang, string>;
const LEVELS = { A1: 'A1', A2: 'A2', B1: 'B1', B2: 'B1', C1: 'B1' } as const satisfies Record<Unit['level'], TutorLevel>;

/** The highest unit that the learner has begun. A learner who began none is at the start. */
export function levelOf(begun: readonly Unit[]): TutorLevel {
  const levels = begun.map((unit) => LEVELS[unit.level]).toSorted();
  return levels.at(-1) ?? 'A1';
}

/** How often each error tag came up in two weeks, the most first. */
function tagCounts(events: readonly ReviewEvent[], lang: Lang): [string, number][] {
  const counts = new Map<string, number>();
  for (const event of liveEvents(events)) {
    if (event.kind !== 'answer' || event.retry || event.errorTag === undefined || !event.itemKey.includes(':' + lang + ':')) continue;
    counts.set(event.errorTag, (counts.get(event.errorTag) ?? 0) + 1);
  }
  return [...counts].toSorted((a, b) => b[1] - a[1]);
}

/** Due today first, then what is new this week. A meaning of an imported dictionary never leaves the device, and it is not in `gloss`. */
function wordsOf({ rows, due, now, lang }: { rows: readonly LearnerItem[]; due: readonly Card[]; now: number; lang: Lang }): string[] {
  const dueKeys = new Set(due.map(({ itemKey }) => itemKey));
  const own = rows.filter((row) => row.lang === lang && row.gloss !== '');
  const isDue = (row: LearnerItem): boolean => candidateKeys(row).some((key) => dueKeys.has(key));
  const fresh = own.filter((row) => !isDue(row) && row.addedAt > now - WEEK_DAYS * DAY_MS).toSorted((a, b) => b.addedAt - a.addedAt);
  return [...own.filter(isDue), ...fresh].slice(0, MOST_WORDS).map((row) => row.lemma + ' = ' + row.gloss);
}

export interface LearnerCardDeps extends TutorReading {
  readWeek: ReadWeek;
}

export function createReadLearnerCard(deps: LearnerCardDeps): ReadLearnerCard {
  const { store, content, readWeek } = deps;
  return async (anchor, now) => {
    const lang = anchor.lang;
    const explainIn = await readExplainLang(store);
    const [{ units, tags }, items, events, due, facts] = await Promise.all([
      content.units(lang),
      store.rows.items.list(),
      store.reviews.since(now - MISS_DAYS * DAY_MS),
      store.cards.due(learningDay(now), ALL_DUE),
      anchorLines({ reading: deps, anchor, explainIn, week: () => readWeek(now) }),
    ]);
    const cards = await store.cards.getMany(units.map((unit) => skillKey(lang, unit.id)));
    const begun = units.filter((_, index) => (cards[index] ?? null) !== null);
    const level = levelOf(begun);
    const dueKeys = new Set(due.map(({ itemKey }) => itemKey));
    const today = learningDay(now);
    const open = units.filter((unit, index) => dueKeys.has(skillKey(lang, unit.id)) || cards[index]?.firstDay === today);
    const misses = tagCounts(events, lang)
      .flatMap(([id, count]) => {
        const tag = tags.find((candidate) => candidate.id === id);
        return tag === undefined ? [] : ['Often missed (' + count + ' times): ' + unmarked(tag.say[explainIn])];
      })
      .slice(0, MOST_TAGS);
    const words = wordsOf({ rows: items, due, now, lang });
    const lines: ContextLine[] = [
      ...facts.map((text): ContextLine => ({ kind: 'anchor', text, weight: WEIGHT.anchor })),
      { kind: 'level', text: 'Level ' + level + '.' + ADDRESS[lang], weight: WEIGHT.level },
      ...misses.map((text): ContextLine => ({ kind: 'miss', text, weight: WEIGHT.miss })),
      ...(open.length === 0 ? [] : [{ kind: 'course', text: 'Now learning: ' + open.map((unit) => unit.title[explainIn]).join(', '), weight: WEIGHT.course } as const]),
      ...(words.length === 0 ? [] : [{ kind: 'word', text: 'Words of the learner: ' + words.join(', '), weight: WEIGHT.word } as const]),
    ];
    return { lang, explainIn, level, lines };
  };
}
