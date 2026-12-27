/** The answers beside a sentence as single texts, and what the blind judges said about each of them. */
import type { Lang } from '#app/lib/lang';
import { sha256 } from '../ai-gates/hash';
import type { BenchRecord } from './drive';
import { allPageJobs, askedToday, type AskedWith, type PageJob } from './jobs';
import { allRecords } from './records';

/** One text that a learner would see. */
export interface PageText {
  /** The question and the text, and no model: two models that write the same are judged once. */
  ref: string;
  text: string;
}

export interface PageAnswer extends AskedWith {
  job: PageJob;
  record: BenchRecord;
  /** Empty: a guard refused the answer. */
  texts: PageText[];
}

const jobKey = (job: { feature: string; target: Lang; source: Lang | null; itemId: string }): string =>
  [job.feature, job.target, job.source ?? '-', job.itemId].join('|');

/** Two new sentences are two outputs. The parts of a sentence are one. */
function textsOf({ feature, shown }: BenchRecord): string[] {
  if (shown === null) return [];
  return feature === 'more-examples' ? shown.split('\n') : [shown.replaceAll('\n', ' / ')];
}

/** Every kept answer of the way of asking and the items of today. */
export function pageAnswers(dir: string): PageAnswer[] {
  const jobs = new Map(allPageJobs().map((job) => [jobKey({ ...job, itemId: job.item.id }), job]));
  const records = allRecords(dir);
  const today = new Map(records.map(({ model }) => model).map((model) => [model, askedToday(model)]));
  return records.flatMap((record) => {
    const key = jobKey(record);
    const job = jobs.get(key);
    const asked = job === undefined ? undefined : today.get(record.model)?.(job);
    if (job === undefined || asked === undefined) return [];
    if (record.askHash !== asked.askHash || record.itemsHash !== asked.itemsHash) return [];
    const texts = textsOf(record).map((text) => ({ text, ref: [key, sha256(text).slice(0, 12)].join('|') }));
    return [{ job, record, ...asked, texts }];
  });
}
