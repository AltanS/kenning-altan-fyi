import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import type { ShownProblem } from '#app/components/model/ask-problem';
import { useTutorServices } from '#app/components/model/tutor-services';
import type { AiProblem } from '#app/lib/ai/model/port';
import type { ModelMark, Tutor, TutorAnchor } from '#app/lib/ai/tutor/contracts';
import { reportError } from '#app/lib/report-error';

export type MissAnchor = Extract<TutorAnchor, { kind: 'miss' }>;

export type Look =
  | { step: 'closed' }
  | { step: 'reading' }
  | { step: 'answer'; couldBeRight: boolean; note: string; mark: ModelMark }
  | { step: 'refused' }
  | { step: 'problem'; problem: ShownProblem }
  /** The model went away since the button was drawn. */
  | { step: 'no-model' };

const CLOSED: Look = { step: 'closed' };
const UNDO_MS = 8000;

function lookOfProblem(problem: AiProblem): Look {
  if (problem === 'not-connected') return { step: 'no-model' };
  return { step: 'problem', problem: problem === 'stopped' ? 'failed' : problem };
}

export function lookOf(answer: Awaited<ReturnType<Tutor['secondLook']>>): Look {
  switch (answer.state) {
    case 'ok':
      return { step: 'answer', ...answer.value, mark: answer.mark };
    case 'refused':
    case 'not-offered':
      return { step: 'refused' };
    case 'no-model':
      return { step: 'no-model' };
    case 'problem':
      return lookOfProblem(answer.problem);
  }
}

export interface SecondLook {
  look: Look;
  ask: () => void;
  close: () => void;
  /** "Not right": takes the text off the page, with the way back in a toast. */
  drop: () => void;
}

/** "Could mine be right too?" The model writes a note. The verdict of the checker stands, whatever it says. */
export function useSecondLook(anchor: MissAnchor): SecondLook {
  const { t } = useTranslation('tutor');
  const { tutor } = useTutorServices();
  const [look, setLook] = useState<Look>(CLOSED);
  const work = useRef<AbortController | null>(null);

  useEffect(() => () => work.current?.abort(), []);

  async function run({ signal }: AbortController): Promise<void> {
    setLook({ step: 'reading' });
    try {
      const answer = await tutor.secondLook(anchor, signal);
      if (!signal.aborted) setLook(lookOf(answer));
    } catch (cause) {
      if (signal.aborted) return;
      reportError(cause, { operation: 'second-look' });
      setLook({ step: 'problem', problem: 'failed' });
    }
  }

  function begin(): AbortController {
    work.current?.abort();
    work.current = new AbortController();
    return work.current;
  }

  function close(): void {
    begin();
    setLook(CLOSED);
  }

  return {
    look,
    ask: () => void run(begin()),
    close,
    drop: () => {
      close();
      toast.success(t('ask.off'), {
        duration: UNDO_MS,
        action: { label: t('ask.undo'), onClick: () => setLook(look) },
      });
    },
  };
}
