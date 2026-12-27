/** The items of a bench run: the single turns of the gate items, one whole talk per scene, the other uses. */
import { LANGS, type Lang } from '#app/lib/lang';
import { FEATURES, listItemFiles, loadItems } from '../ai-gates/items';
import { planJobs, type Job } from '../ai-gates/runner';
import { isAppPair } from './pairs';

export type TalkJob = Extract<Job, { feature: 'talk' }>;

const talkJobs = (target?: Lang): TalkJob[] =>
  planJobs(listItemFiles({ feature: 'talk', target })).flatMap((job) => (job.feature === 'talk' ? job : []));

/** `lines` per language: whole item talks, spread over the scenes, until there are enough learner lines. */
export function singleTalkJobs(lines = Number.POSITIVE_INFINITY): TalkJob[] {
  const counts = new Map<Lang, number>();
  // The first talk of every scene, then the second ones.
  const ordered = talkJobs().toSorted((a, b) =>
    (a.item.id.split('#')[1] ?? '').localeCompare(b.item.id.split('#')[1] ?? ''),
  );
  return ordered.filter((job) => {
    const count = counts.get(job.target) ?? 0;
    if (count >= lines) return false;
    counts.set(job.target, count + job.item.says.length);
    return true;
  });
}

/** One talk for every scene. The learner lines of the item are not used. */
export function wholeTalkJobs(): TalkJob[] {
  return talkJobs().filter((job) => job.item.id.endsWith('#1'));
}

/** The uses that are no talk. `limit` counts items per file. */
export function otherJobs(limit?: number): Job[] {
  return [...planJobs(listItemFiles({}), limit).filter((job) => job.feature !== 'talk'), ...otherPairJobs(limit)];
}

export const OTHER_FEATURES = FEATURES.filter((feature) => feature !== 'talk');

/** The pairs without a prompt in the app, on the sentences of "explain this sentence", which stand in all four. */
function otherPairJobs(limit = Number.POSITIVE_INFINITY): Job[] {
  const file = loadItems('explain-sentence', 'en');
  if (file.feature !== 'explain-sentence') throw new Error('Not the sentence file.');
  return LANGS.flatMap((source) =>
    LANGS.filter((target) => target !== source && !isAppPair(source, target)).flatMap((target) =>
      file.items.slice(0, limit).map((item): Job => ({
        feature: 'translate',
        target,
        source,
        item: { id: item.id, text: item.texts[source] },
      })),
    ),
  );
}
