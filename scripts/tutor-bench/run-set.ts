/** One condition, a model and a way of asking, through one set of items. Kept records are not made again. */
import { nodeAsk, pool, runItem, runWholeTalk, type Way } from './drive';
import type { Ask } from '../ai-gates/runner';
import { otherJobs, singleTalkJobs, wholeTalkJobs, type TalkJob } from './jobs';
import { PERSONAS, type Learner } from './learner';
import { openRecords, recordKey } from './records';

export { nodeAsk };

export type BenchSet = 'single' | 'talks' | 'other';

export interface Condition {
  out: string;
  set: BenchSet;
  /** Single: learner lines per language. Other: items per file. */
  lines?: number;
  who: { model: string; way: Way };
  /** A new asker for every item: one holds one talk at a time. */
  asker: () => Ask;
  learnerModel: Learner['model'];
  width: number;
}

/** By the place of the scene in its language, so every model hears the same learner in the same scene. */
function personaOf(job: TalkJob): string {
  const sameLang = wholeTalkJobs().filter((other) => other.target === job.target);
  return PERSONAS[sameLang.findIndex((other) => other.item.id === job.item.id) % PERSONAS.length] ?? '';
}

function jobsOf({ set, lines }: Condition) {
  if (set === 'single') return singleTalkJobs(lines);
  if (set === 'talks') return wholeTalkJobs();
  return otherJobs(lines);
}

export async function runSet(condition: Condition): Promise<{ made: number; failed: number }> {
  const { out, set, who, asker, learnerModel, width } = condition;
  // The other uses have one way of asking, the one of the app.
  if (set === 'other' && who.way !== 'A') return { made: 0, failed: 0 };
  const records = openRecords(out, who.model, who.way);
  const kept = set === 'talks' ? 'talks' : 'single';
  const open = jobsOf(condition).filter(
    (job) =>
      !records.has(
        recordKey({ set: kept, feature: job.feature, target: job.target, source: job.source, itemId: job.item.id }),
      ),
  );
  let failed = 0;
  let made = 0;
  await pool(open, width, async (job) => {
    // A model that does not work is dropped, and does not cost a call for every item.
    if (failed >= 3) return;
    const ask = asker();
    try {
      if (set === 'talks' && job.feature === 'talk') {
        const learner = { model: learnerModel, lang: job.target, persona: personaOf(job) };
        records.add(await runWholeTalk({ job, learner, ask, who }));
      } else {
        records.add(await runItem(job, ask, who));
      }
      made += 1;
    } catch (error) {
      failed += 1;
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`${who.model} ${who.way} ${job.feature} ${job.item.id}: ${reason}`);
    }
  });
  return { made, failed };
}
