/**
 * The run of one course as a state machine. Network, store and clock come in from outside.
 *
 * THE STATE IS THE LIST OF ANSWERS. Every answer of a model is saved under the name of its step, and the run
 * reads a saved answer instead of asking again. So going on after a closed tab is the same code as the first
 * time, and it pays nothing twice.
 */
import { z } from 'zod';

import { EXPLAIN_LANGS, LANGS } from '#app/lib/lang';
import { buildCourse, itemFaults, mistakeId, toOwnItem, toOwnPart, withCleanIds } from './assemble';
import { isNamedWrong, isSolved, toExercise } from './check';
import { partDraft, planDraft, rulingDraft, solverDraft, type ItemDraft, type PlanDraft } from './draft';
import { ITEMS_PER_PART, LEVELS, type OwnCourse, type OwnItem, type OwnPart } from './format';
import type { MakerProblem } from './problem';
import { partPrompt, planPrompt, PROMPT_VERSION, rulingPrompt, solverPrompt, solverTask, type Doubt, type Prompt } from './prompts';

export const makerStateSchema = z.object({
  version: z.literal(1),
  courseId: z.string(),
  day: z.string(),
  wish: z.object({ request: z.string(), lang: z.enum(LANGS), explainIn: z.enum(EXPLAIN_LANGS), level: z.enum(LEVELS).nullable() }),
  models: z.object({ advanced: z.string().min(1), fast: z.string().min(1) }),
  limitUsd: z.number(),
  spentUsd: z.number(),
  /** The learner has seen the plan and said go. */
  approved: z.boolean(),
  /** Parts that kept too few exercises. "Go" writes them anew. */
  failedParts: z.array(z.number()).default([]),
  /** The JSON text of each answer, by the name of its step. */
  answers: z.record(z.string(), z.string()),
});

export type MakerState = z.infer<typeof makerStateSchema>;

export type Tier = keyof MakerState['models'];

export interface AskInput {
  step: string;
  model: string;
  schema: z.core.JSONSchema.BaseSchema;
  prompt: Prompt;
  effort: 'low' | 'medium';
  maxTokens: number;
}

export type Answer =
  | { ok: true; text: string; usd: number }
  /** `retryAfterMs` null: asking again makes no sense. */
  | { ok: false; problem: MakerProblem; usd: number; retryAfterMs: number | null };

/** Dollars per token. */
export interface Price {
  prompt: number;
  completion: number;
}

export type PartStep = 'waiting' | 'writing' | 'solving' | 'ruling' | 'done' | 'failed';

export interface RunPorts {
  ask: (input: AskInput) => Promise<Answer>;
  save: (state: MakerState) => Promise<void>;
  wait: (ms: number) => Promise<void>;
  priceOf: (model: string) => Price;
  /** True after "Stop": no new call starts. A call that is on its way is paid, so its answer is kept. */
  isStopped: () => boolean;
  onPart: (index: number, step: PartStep) => void;
  onSpent: () => void;
}

export class MakerStop extends Error {
  constructor(readonly problem: MakerProblem) {
    super(problem);
    this.name = 'MakerStop';
  }
}

interface CallInput<Schema extends z.ZodType> {
  step: string;
  tier: Tier;
  schema: Schema;
  prompt: Prompt;
  maxTokens: number;
}

/** About three letters of these texts make one token. Too many tokens here only stops a run earlier. */
const LETTERS_PER_TOKEN = 3;
const ATTEMPTS = 2;
/** A part that keeps too few exercises is written once more. */
const PART_VERSIONS = 2;
const ROUNDS = 2;
const MAX_TOKENS = { plan: 8000, part: 32_000, solve: 12_000, rule: 24_000 };

function readAnswer<Schema extends z.ZodType>(schema: Schema, text: string): z.infer<Schema> | null {
  try {
    const read = schema.safeParse(JSON.parse(text));
    return read.success ? read.data : null;
  } catch {
    return null;
  }
}

/** Keeps the calls that run at the same time inside the limit of the course. */
function createBudget(state: MakerState) {
  let reserved = 0;
  let waiting: (() => void)[] = [];
  return {
    /** False when the call could pass the limit even alone. */
    async reserve(worst: number): Promise<boolean> {
      while (state.spentUsd + reserved + worst > state.limitUsd) {
        if (reserved === 0) return false;
        await new Promise<void>((resolve) => waiting.push(resolve));
      }
      reserved += worst;
      return true;
    },
    release(worst: number): void {
      reserved = Math.max(0, reserved - worst);
      const woken = waiting;
      waiting = [];
      for (const wake of woken) wake();
    },
  };
}

export function createRun(state: MakerState, ports: RunPorts) {
  const budget = createBudget(state);
  const { wish } = state;

  async function attempt<Schema extends z.ZodType>({ step, tier, schema, prompt, maxTokens }: CallInput<Schema>) {
    if (ports.isStopped()) throw new MakerStop('stopped');
    const model = state.models[tier];
    const price = ports.priceOf(model);
    const jsonSchema = z.toJSONSchema(schema);
    const letters = prompt.system.length + prompt.user.length + JSON.stringify(jsonSchema).length;
    const worst = (letters / LETTERS_PER_TOKEN) * price.prompt + maxTokens * price.completion;
    if (!(await budget.reserve(worst))) throw new MakerStop('limit');
    try {
      // "Stop" may have come while this call waited for room under the limit.
      if (ports.isStopped()) throw new MakerStop('stopped');
      const answer = await ports.ask({ step, model, schema: jsonSchema, prompt, effort: 'medium', maxTokens });
      state.spentUsd += answer.usd;
      ports.onSpent();
      return answer;
    } finally {
      budget.release(worst);
    }
  }

  async function call<Schema extends z.ZodType>(input: CallInput<Schema>): Promise<z.infer<Schema>> {
    const saved = state.answers[input.step];
    const known = saved === undefined ? null : readAnswer(input.schema, saved);
    if (known !== null) return known;

    for (let tries = 1; ; tries += 1) {
      const answer = await attempt(input);
      const read = answer.ok ? readAnswer(input.schema, answer.text) : null;
      if (answer.ok && read !== null) state.answers[input.step] = answer.text;
      // Also after a failed call: what it cost must not be forgotten.
      await ports.save(state);
      if (read !== null) return read;
      const retryAfterMs = answer.ok ? 0 : answer.retryAfterMs;
      if (retryAfterMs === null || tries >= ATTEMPTS) throw new MakerStop(answer.ok ? 'unreadable' : answer.problem);
      await ports.wait(retryAfterMs);
    }
  }

  function plan(): Promise<PlanDraft> {
    return call({ step: 'plan', tier: 'advanced', schema: planDraft, prompt: planPrompt(wish), maxTokens: MAX_TOKENS.plan });
  }

  /** One writing of one part, with its rounds of checks. null when too little of it is left. */
  async function writePart(course: PlanDraft, index: number, version: number) {
    const name = `${index + 1}.${version}`;
    ports.onPart(index, 'writing');
    const draft = await call({
      step: `part:${name}`,
      tier: 'advanced',
      schema: partDraft,
      prompt: partPrompt({ wish, plan: course, index }),
      maxTokens: MAX_TOKENS.part,
    });
    const mistakes = draft.mistakes.map((mistake) => mistakeId(mistake.id));
    const items = new Map<string, ItemDraft>(
      draft.items.map((item, place) => [`${index + 1}.${String(place + 1).padStart(2, '0')}`, withCleanIds(item)]),
    );
    const solved = new Set<string>();
    const changed = new Set<string>();

    let open = [...items.keys()];
    for (let round = 1; round <= ROUNDS && open.length > 0; round += 1) {
      ports.onPart(index, 'solving');
      const tasks = open.flatMap((id) => {
        const item = items.get(id);
        return item === undefined ? [] : [solverTask(id, item)];
      });
      const solutions = await call({
        step: `solve:${name}.${round}`,
        tier: 'fast',
        schema: solverDraft,
        prompt: solverPrompt({ wish, tasks }),
        maxTokens: MAX_TOKENS.solve,
      });
      const doubts: Doubt[] = open.flatMap((id) => {
        const item = items.get(id);
        if (item === undefined) return [];
        const exercise = toExercise({ id, item, explainIn: wish.explainIn });
        const solution = solutions.solved.find((entry) => entry.id === id);
        const answers = solution?.answers ?? [];
        const checked = { exercise, answers, lang: wish.lang };
        const agrees = isSolved(checked) && !isNamedWrong(checked);
        if (agrees) solved.add(id);
        const found = itemFaults({ id, item, wish, mistakes });
        if (!agrees) found.push(`the second reader answered: ${answers.join(' / ') || 'nothing'}`);
        if (solution?.remark) found.push(`the second reader says: ${solution.remark}`);
        return found.length === 0 ? [] : [{ id, item, found: found.join('. ') }];
      });
      if (doubts.length === 0) break;

      ports.onPart(index, 'ruling');
      const { rulings } = await call({
        step: `rule:${name}.${round}`,
        tier: 'advanced',
        schema: rulingDraft,
        prompt: rulingPrompt({ wish, part: draft, doubts }),
        maxTokens: MAX_TOKENS.rule,
      });
      open = [];
      for (const { id } of doubts) {
        const ruling = rulings.find((entry) => entry.id === id);
        if (ruling?.ruling === 'keep') continue;
        solved.delete(id);
        if (ruling?.ruling === 'replace' && ruling.item !== null) {
          items.set(id, withCleanIds(ruling.item));
          changed.add(id);
          open.push(id);
          continue;
        }
        items.delete(id);
      }
    }

    const kept: OwnItem[] = [...items].flatMap(([id, item]) =>
      itemFaults({ id, item, wish, mistakes }).length === 0 ? [toOwnItem(id, item)] : [],
    );
    if (kept.length < ITEMS_PER_PART.min) return null;
    const planned = course.parts[index];
    const part = toOwnPart({ number: index + 1, title: planned?.title ?? '', goal: planned?.goal ?? '', draft, items: kept });
    if (part === null) return null;
    return {
      part,
      solvedBlind: part.items.filter((item) => solved.has(item.id)).length,
      changed: part.items.filter((item) => changed.has(item.id)).length,
      dropped: draft.items.length - part.items.length,
    };
  }

  async function makePart(course: PlanDraft, index: number) {
    try {
      for (let version = 1; version <= PART_VERSIONS; version += 1) {
        const made = await writePart(course, index, version);
        if (made === null) continue;
        ports.onPart(index, 'done');
        return made;
      }
      state.failedParts.push(index);
      await ports.save(state);
      throw new MakerStop('part-failed');
    } catch (cause) {
      ports.onPart(index, 'failed');
      throw cause;
    }
  }

  /** All parts at the same time, then the course. Throws the MakerStop of the first part that failed. */
  async function make(): Promise<OwnCourse> {
    const course = await plan();
    if (course.answer !== 'course') throw new MakerStop('refused');
    // Every part ends before this does, so that no answer arrives after the run has said it stopped.
    const ended = await Promise.allSettled(course.parts.slice(0, 4).map((_part, index) => makePart(course, index)));
    const failed = ended.find((result) => result.status === 'rejected');
    if (failed !== undefined) throw failed.reason;
    const made = ended.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    const parts: OwnPart[] = made.map((result) => result.part);
    const total = (count: 'solvedBlind' | 'changed' | 'dropped'): number => made.reduce((sum, result) => sum + result[count], 0);
    const built = buildCourse({
      courseId: state.courseId,
      day: state.day,
      wish,
      head: course,
      parts,
      madeBy: { ...state.models, promptVersion: PROMPT_VERSION },
      checked: { solvedBlind: total('solvedBlind'), changed: total('changed'), dropped: total('dropped') },
    });
    if (built === null) throw new MakerStop('unreadable');
    return built;
  }

  return { plan, make };
}

/** Drops the answers of the parts that failed, so that "try again" writes them anew. What they cost stays counted. */
export function forgetFailedParts(state: MakerState): void {
  const names = new Set(state.failedParts.map((index) => String(index + 1)));
  state.failedParts = [];
  state.answers = Object.fromEntries(
    Object.entries(state.answers).filter(([step]) => !names.has(/^(?:part|solve|rule):(\d+)\./u.exec(step)?.[1] ?? '')),
  );
}

/** A guess before "go", from what the runs of docs/own-courses.md used. It is no promise. */
export function estimateUsd({ parts, advanced, fast }: { parts: number; advanced: Price; fast: Price }): number {
  const write = 3000 * advanced.prompt + 9000 * advanced.completion;
  const solve = 3000 * fast.prompt + 3000 * fast.completion;
  const rule = 2000 * advanced.prompt + 1500 * advanced.completion;
  return parts * (write + solve + rule);
}
