/** The one run of the course maker, as the list of courses shows it. Loaded late, because most learners have none. */
import { maker } from '#app/lib/own-course/client';
import { planDraft } from '#app/lib/own-course/draft';
import type { MakerState } from '#app/lib/own-course/run';
import type { RunStatus, RunView } from '#app/lib/own-course/worker/protocol';
import { reportError } from '#app/lib/report-error';
import { OPEN_DATABASE } from '#app/lib/store/app-device';
import { makerStore } from '#app/lib/store/maker-store';

export interface OpenRun {
  /** The title of the plan, or the wish while there is no plan. */
  title: string;
  state: 'unplanned' | 'planned' | 'writing' | 'stopped' | 'done' | 'again';
  /** null when nobody counted: only the worker of the maker knows, and it does not start for a list. */
  ready: { done: number; total: number } | null;
}

export type RunSaid = Pick<RunView, 'status' | 'plan' | 'wish' | 'parts' | 'rewrite'>;

const STATES = {
  planning: 'unplanned',
  question: 'unplanned',
  refused: 'unplanned',
  planned: 'planned',
  making: 'writing',
  stopped: 'stopped',
  done: 'done',
} as const satisfies Record<RunStatus, OpenRun['state']>;

export function openRunOf({ status, plan, wish, parts, rewrite }: RunSaid): OpenRun {
  const done = parts.filter(({ step }) => step === 'done').length;
  const title = plan?.title ?? wish.request;
  // "0 of 1 parts are ready" would say less than nothing about one part that is written again.
  if (rewrite !== null) return { title, state: status === 'done' ? 'done' : 'again', ready: null };
  return { title, state: STATES[status], ready: { done, total: parts.length } };
}

function savedTitle({ answers, rewrite }: MakerState): string | null {
  if (rewrite !== null) return rewrite.course.title;
  try {
    const plan = planDraft.safeParse(JSON.parse(answers.plan ?? 'null')).data;
    return plan?.answer === 'course' ? plan.title : null;
  } catch {
    return null;
  }
}

/** What a tab that was closed has left behind. */
export function savedRunOf(state: MakerState): OpenRun {
  const title = savedTitle(state);
  if (title === null) return { title: state.wish.request, state: 'unplanned', ready: null };
  if (state.answers.course !== undefined) return { title, state: 'done', ready: null };
  if (state.rewrite !== null) return { title, state: 'again', ready: null };
  return { title, state: state.approved ? 'stopped' : 'planned', ready: null };
}

/** Says what there is now and with every change. It never starts the worker of the maker: a list is no reason for one. */
export function watchOpenRun(show: (run: OpenRun | null) => void): () => void {
  if (maker.snapshot().account !== null) {
    const showNow = (): void => {
      const { run } = maker.snapshot();
      show(run === null ? null : openRunOf(run));
    };
    showNow();
    return maker.subscribe(showNow);
  }
  let isCurrent = true;
  const read = async (): Promise<void> => {
    const saved = await makerStore(OPEN_DATABASE).readRun();
    if (isCurrent) show(saved === null ? null : savedRunOf(saved));
  };
  read().catch((cause: Error) => reportError(cause, { operation: 'read-open-run' }));
  return () => {
    isCurrent = false;
  };
}
