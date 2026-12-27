/** The items of a bench run: the single turns of the test talks, one whole talk per scene, and the uses beside a sentence. */
import { LANGS, type Lang } from '#app/lib/lang';
import { hashOfStyle, itemsHash } from '../ai-gates/hash';
import { listItemFiles, loadItems, MOVE_OF } from '../ai-gates/items';
import { planJobs, type Job } from '../ai-gates/runner';
import { shareOf, styleOfModel } from './models';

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

export type PageJob = Exclude<Job, TalkJob>;

/** Questions of one language. A refused answer is not read, so there are more than the 60 that a result needs. */
const QUESTIONS = { 'explain-sentence': 90, translate: 72 } as const;

/** The three other languages take turns, each with sentences of its own while there are enough. */
function sentenceJobs(feature: keyof typeof QUESTIONS, target: Lang): PageJob[] {
  const file = loadItems('explain-sentence', target);
  if (file.feature !== 'explain-sentence') throw new Error('Not the sentence file.');
  const { items } = file;
  const sources = LANGS.filter((lang) => lang !== target);
  const perSource = QUESTIONS[feature] / sources.length;
  return sources.flatMap((source, turn) =>
    Array.from({ length: perSource }, (_, at) => items[(turn * perSource + at) % items.length]).flatMap(
      (item): PageJob[] => {
        if (item === undefined) return [];
        if (feature === 'explain-sentence') return [{ feature, target, source, item }];
        return [{ feature, target, source, item: { id: item.id, text: item.texts[source] } }];
      },
    ),
  );
}

function phraseJobs(target: Lang): PageJob[] {
  const file = loadItems('more-examples', target);
  if (file.feature !== 'more-examples') throw new Error('Not the phrase file.');
  return file.items.map((item): PageJob => ({ feature: file.feature, target, source: null, item }));
}

/** The uses beside a sentence, in every language and from every other one. */
export function allPageJobs(): PageJob[] {
  return LANGS.flatMap((target) =>
    sentenceJobs('explain-sentence', target).concat(phraseJobs(target), sentenceJobs('translate', target)),
  );
}

/** The part of them that is asked of this model. */
export function pageJobsOf(model: string): PageJob[] {
  const { at, of } = shareOf(model);
  return allPageJobs().filter((_, index) => index % of === at);
}

/** The way of asking and the items behind an answer. A result counts only while both are those of today. */
export interface AskedWith {
  askHash: string;
  itemsHash: string;
}

/** With what this model is asked today. The files of a use and a language are hashed once. */
export function askedToday(model: string): (job: PageJob) => AskedWith {
  const known = new Map<string, AskedWith>();
  return ({ feature, target }) => {
    const name = `${feature} ${target}`;
    const move = MOVE_OF[feature];
    const asked = known.get(name) ?? {
      askHash: hashOfStyle({ move, style: styleOfModel(move, model) }),
      itemsHash: itemsHash(feature === 'more-examples' ? feature : 'explain-sentence', target),
    };
    known.set(name, asked);
    return asked;
  };
}
