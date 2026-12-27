/**
 * The question to the tutor in React. HOW TO USE IT:
 *
 *   const ask = useAsk(anchor);                   // one run for the life of the component: give it a key per anchor
 *   <TextButton onClick={() => void ask.run.open()}>  // the field, or ask.run.ask(null) for a question that is a button
 *   {ask.state.step !== 'closed' && <AskFlow ask={ask} />}
 *   {ask.sheet}                                   // beside both, so that it stays while the box comes and goes
 */
import { createElement, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import type { InfoLine } from '#app/lib/ai/tutor/ask-table';
import type { ModelMark, TutorModel } from '#app/lib/ai/tutor/contracts';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import type { Arrival } from './ask-waiting';
import { createAskRun, moveOf, type AskAnchor, type AskRun, type AskRunDeps, type AskState } from './ask-run';
import { holdQuestion, takeQuestion } from './held-question';
import { useTutorServices } from './tutor-services';

export interface Ask {
  run: AskRun;
  state: AskState;
  /** What our tests say about this model for this kind of question. */
  infoOf: (model: Pick<TutorModel | ModelMark, 'family' | 'cls'>) => InfoLine;
  /** The model file on its way, or null. */
  arrival: Arrival | null;
  pause: () => void;
  goOn: () => void;
  /** Keeps an answer on the screen as a note, and says so when that fails. */
  keep: (id: number) => void;
  /** Takes the answer off the page, with the way back in a toast. */
  drop: () => void;
  /** "Who should answer your questions?" It also opens by itself for a question that has nobody to go to. */
  openSheet: () => void;
  sheet: ReactNode;
}

const UNDO_MS = 8000;
const fault = (cause: unknown): void => reportError(cause, { operation: 'tutor-ask' });

/** Tells the run when a model was connected, chosen or removed, in this tab or in another one. */
function useModelNews(run: AskRun, step: AskState['step'], isArriving: boolean): void {
  const { kv, live } = useStore();
  const isWaiting = step === 'field' || step === 'none' || step === 'held';
  useEffect(() => {
    if (!isWaiting || isArriving) return;
    const read = () => Promise.all([kv.get('aiRoles'), kv.get('aiConnections')]);
    return live.watch(read, () => void run.modelsChanged().catch(fault), fault);
  }, [kv, live, run, isWaiting, isArriving]);
}

/** The run of this place from before, or a new one that is remembered. */
function rememberedRun(kept: Map<string, AskRun>, deps: AskRunDeps): AskRun {
  const key = JSON.stringify(deps.anchor);
  const before = kept.get(key);
  if (before !== undefined) return before;
  const run = createAskRun(deps);
  kept.set(key, run);
  return run;
}

/**
 * 'kept' is for a text that stands on its page without a tap: with it, the learner who comes back finds the same run,
 * and no model is asked, or paid, a second time. A run that was left while it was writing is still in 'writing'.
 */
export function useAsk(anchor: AskAnchor, kept?: Map<string, AskRun>): Ask {
  const { t } = useTranslation(['tutor', 'settings']);
  const { tutor, notes, arrival, FirstModelSheet } = useTutorServices();
  const [run] = useState(() => {
    const deps = { anchor, tutor, notes, arrival, onFault: fault };
    return kept === undefined ? createAskRun(deps) : rememberedRun(kept, deps);
  });
  const state = useSyncExternalStore(run.subscribe, run.read, run.read);
  const coming = useSyncExternalStore(arrival.subscribe, arrival.read, arrival.read);
  /** The sheet is drawn from the first time it opens, so that a closed one can still slide away. */
  const [sheet, setSheet] = useState<'unused' | 'open' | 'closed'>('unused');

  useModelNews(run, state.step, coming !== null);
  useEffect(() => () => run.end(), [run]);
  useEffect(() => {
    const words = takeQuestion(run.anchor);
    if (words !== null) run.resume(words).catch(fault);
  }, [run]);
  // The sheet can lead to a sign-in on another page, and the typed words go along. A closed sheet leaves nothing behind.
  const held = state.step === 'held' ? state.question : null;
  useEffect(() => {
    if (sheet !== 'open') return;
    holdQuestion(run.anchor, held);
    return () => holdQuestion(run.anchor, null);
  }, [run, sheet, held]);
  useEffect(() => {
    if (state.step === 'held' && arrival.read() === null) setSheet('open');
  }, [state.step, arrival]);

  return {
    run,
    state,
    infoOf: ({ family, cls }) => tutor.infoOf({ family, cls, move: moveOf(anchor), lang: anchor.lang }),
    arrival: coming,
    pause: arrival.pause,
    goOn: arrival.goOn,
    keep: (id) => {
      run.keep(id).catch((cause: unknown) => {
        reportError(cause, { operation: 'tutor-keep' });
        toast.error(t('settings:writeFailed'));
      });
    },
    drop: () => {
      const undo = run.drop();
      toast.success(t('ask.off'), { duration: UNDO_MS, action: { label: t('ask.undo'), onClick: undo } });
    },
    openSheet: () => setSheet('open'),
    sheet:
      sheet === 'unused' ? null : (
        createElement(FirstModelSheet, {
          isOpen: sheet === 'open',
          onClose: () => {
            setSheet('closed');
            run.sheetClosed().catch(fault);
          },
        })
      ),
  };
}
