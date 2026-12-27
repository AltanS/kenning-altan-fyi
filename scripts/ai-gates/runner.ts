/** Which answers a run still needs, and how one of them is made. No browser here, the page is a function. */
import { ASK_TABLE } from '#app/lib/ai/tutor/ask-table';
import { translationFacts } from '#app/lib/ai/tutor/moves/second-translation';
import type { Lang } from '#app/lib/lang';
import type { Hashes } from './hash';
import { sourcesOf, type ItemFile } from './items';
import { lineKey, type RunLine, type RunTurn } from './lines';
import type { PageReply, PageRequest } from './page/protocol';
import { repoLexicon } from './repo-lexicon';

/** The only row with room for them. A model of another row is asked without, see page-moves.ts. */
const FACT_TOKENS = ASK_TABLE['second-translation'].small.contextTokens;

export type Ask = (request: PageRequest) => Promise<PageReply>;

type ItemOf<Feature extends ItemFile['feature']> = Extract<ItemFile, { feature: Feature }>['items'][number];

/** One talk of a scene. Its id is "<scene item>#<number>". */
export interface TalkJobItem {
  id: string;
  scene: ItemOf<'talk'>['scene'];
  says: string[];
}

export type Job = { target: Lang; source: Lang | null } & (
  | { feature: 'explain-sentence'; item: ItemOf<'explain-sentence'> }
  | { feature: 'more-examples'; item: ItemOf<'more-examples'> }
  | { feature: 'translate'; item: ItemOf<'translate'> }
  | { feature: 'talk'; item: TalkJobItem }
);

function jobsOfSource(file: ItemFile, source: Lang | null, limit: number): Job[] {
  const { target } = file;
  switch (file.feature) {
    case 'explain-sentence':
      return file.items.slice(0, limit).map((item): Job => ({ target, source, feature: file.feature, item }));
    case 'more-examples':
      return file.items.slice(0, limit).map((item): Job => ({ target, source, feature: file.feature, item }));
    case 'translate':
      return file.items.slice(0, limit).map((item): Job => ({ target, source, feature: file.feature, item }));
    case 'talk':
      return file.items.slice(0, limit).flatMap(({ id, scene, talks }) =>
        talks.map((says, index): Job => {
          const item = { id: `${id}#${index + 1}`, scene, says };
          return { target, source, feature: file.feature, item };
        }),
      );
  }
}

/** `limit` counts items per file, each of them runs for every source language of the file. */
export function planJobs(files: readonly ItemFile[], limit = Number.POSITIVE_INFINITY): Job[] {
  return files.flatMap((file) =>
    sourcesOf(file.feature, file.target).flatMap((source) => jobsOfSource(file, source, limit)),
  );
}

export function openJobs(
  jobs: readonly Job[],
  run: { tier: 'c' | 'd'; modelId: string },
  done: ReadonlySet<string>,
): Job[] {
  return jobs.filter((job) => !done.has(lineKey({ ...run, ...job, itemId: job.item.id })));
}

const STOPPED = new Set<PageReply['state']>(['stopped', 'absent']);

/** A model that stops is loaded once more. A second stop of the same request ends the run. */
export async function askAgainOnce(ask: Ask, request: PageRequest): Promise<PageReply> {
  const first = await asked(ask, request);
  if (!STOPPED.has(first.state)) return first;
  await asked(ask, { kind: 'load' });
  const again = await asked(ask, request);
  if (!STOPPED.has(again.state)) return again;
  throw new Error(`The model stopped twice on the same request (${request.kind}). The run ends here, start it again.`);
}

async function asked(ask: Ask, request: PageRequest): Promise<PageReply> {
  const reply = await ask(request);
  if (reply.state === 'other-tab') throw new Error('Another tab holds the model. End the other Chrome first.');
  return reply;
}

function meaningOf(item: ItemOf<'more-examples'>, target: Lang): string {
  // The language of the meaning in the worked example of the feature's prompt.
  const meaning = item.meaning[target === 'en' ? 'de' : 'en'];
  if (meaning === undefined) throw new Error(`Item ${item.id} has no meaning for the prompt.`);
  return meaning;
}

function requestOf(job: Exclude<Job, { feature: 'talk' }>): PageRequest {
  const { target, source } = job;
  if (job.feature === 'more-examples') {
    const { item } = job;
    return {
      kind: 'examples',
      lang: target,
      phrase: item.phrase,
      meaning: meaningOf(item, target),
      pattern: item.pattern,
      own: item.own ?? '',
    };
  }
  if (source === null) throw new Error(`${job.feature} needs a source language.`);
  if (job.feature === 'translate') {
    const text = { text: job.item.text, from: source, to: target };
    const facts = translationFacts({ ...text, lexicon: repoLexicon(), mostTokens: FACT_TOKENS });
    return { kind: 'translate', ...text, facts };
  }
  return {
    kind: 'sentence',
    sentence: job.item.texts[target],
    lang: target,
    translation: job.item.texts[source],
    translationLang: source,
  };
}

type Answer = Pick<RunLine, 'shown' | 'failure' | 'raw' | 'tokens' | 'ms' | 'turns'>;

const tokensOf = (reply: PageReply) => reply.raw.reduce((sum, raw) => sum + raw.tokens, 0);

async function answerTalk(item: TalkJobItem, ask: Ask): Promise<Answer> {
  const opened = await askAgainOnce(ask, { kind: 'talk-open', scene: item.scene });
  if (opened.state !== 'ok') throw new Error(`No talk opened for ${item.id}.`);
  const turns: RunTurn[] = [];
  let tokens = 0;
  for (const says of item.says) {
    const reply = await askAgainOnce(ask, { kind: 'talk-say', text: says });
    if (reply.turn === undefined) throw new Error(`The talk of ${item.id} answered no turn.`);
    turns.push({ says, ...reply.turn, by: reply.raw.map((raw) => raw.text), ms: reply.ms });
    tokens += tokensOf(reply);
    if (reply.turn.ended) break;
  }
  return { shown: null, failure: null, raw: [], tokens, ms: turns.reduce((sum, turn) => sum + turn.ms, 0), turns };
}

export async function answerJob(job: Job, ask: Ask): Promise<Answer> {
  if (job.feature === 'talk') return answerTalk(job.item, ask);
  const reply = await askAgainOnce(ask, requestOf(job));
  return {
    shown: reply.shown,
    failure: reply.failure,
    raw: reply.raw.map((raw) => raw.text),
    tokens: tokensOf(reply),
    ms: reply.ms,
  };
}

export function lineOf(opts: {
  job: Job;
  answer: Answer;
  run: { tier: 'c' | 'd'; modelId: string };
  hashes: Hashes;
  startedAt: string;
}): RunLine {
  const { job, answer, run, hashes, startedAt } = opts;
  return {
    ...run,
    feature: job.feature,
    target: job.target,
    source: job.source,
    itemId: job.item.id,
    promptHash: hashes.prompt(job.feature),
    itemsHash: hashes.items(job.feature, job.target),
    ...answer,
    startedAt,
  };
}
