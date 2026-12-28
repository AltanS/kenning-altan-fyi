/** A second translation beside the one of the engine. It comes only after a tap, because it sends the text to a model. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { shownProblem } from '#app/components/practice/talk/talk-problem';
import type { AiProblem } from '#app/lib/ai/model/port';
import type { ModelMark, TutorAnswer, TutorModel } from '#app/lib/ai/tutor/contracts';
import type { Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';
import { AskNotice, AskProblem } from './ask-problem';
import { useAbortable } from './hooks';
import { StillWriting } from './model-answer';
import { ModelLine, whoOf } from './model-line';
import { useTutorServices } from './tutor-services';

export interface SecondRequestProps {
  text: string;
  from: Lang;
  to: Lang;
  /** The text of the first answer, which stays on the screen in every case. */
  first: string;
}

export type SecondState =
  | { kind: 'idle' }
  | { kind: 'writing' }
  | { kind: 'ok'; text: string; mark: ModelMark }
  | { kind: 'same' }
  | { kind: 'refused' }
  | { kind: 'problem'; problem: AiProblem };

export function secondState(answer: TutorAnswer<{ text: string; isSame: boolean }>): SecondState {
  switch (answer.state) {
    case 'ok':
      return answer.value.isSame ? { kind: 'same' } : { kind: 'ok', text: answer.value.text, mark: answer.mark };
    case 'refused':
    case 'not-offered':
      return { kind: 'refused' };
    case 'problem':
      return { kind: 'problem', problem: answer.problem };
    case 'no-model':
      return { kind: 'problem', problem: 'not-connected' };
  }
}

export interface Second {
  state: SecondState;
  ask: () => void;
  close: () => void;
}

export function useSecondTranslation({ text, from, to, first }: SecondRequestProps): Second {
  const { tutor } = useTutorServices();
  const nextSignal = useAbortable();
  const [state, setState] = useState<SecondState>({ kind: 'idle' });

  async function ask(): Promise<void> {
    const signal = nextSignal();
    setState({ kind: 'writing' });
    try {
      const answer = await tutor.secondTranslation({ text, from, to, first, signal });
      if (!signal.aborted) setState(secondState(answer));
    } catch (cause) {
      if (signal.aborted) return;
      reportError(cause, { operation: 'second-translation' });
      setState({ kind: 'problem', problem: 'failed' });
    }
  }

  return { state, ask: () => void ask(), close: () => setState({ kind: 'idle' }) };
}

export interface SecondTranslationProps {
  second: Second;
  model: TutorModel;
  to: Lang;
}

/** What came of the tap. Nothing before it: the button stands with the other one. */
export function SecondTranslation({ second, model, to }: SecondTranslationProps) {
  const { t } = useTranslation(['tutor', 'explain']);
  const { tutor } = useTutorServices();
  const { state, ask, close } = second;
  switch (state.kind) {
    case 'idle':
      return null;
    case 'writing':
      return (
        <output className="mt-3 block min-h-14 border-t pt-3">
          <StillWriting>{t('page.secondWriting', { model: model.label })}</StillWriting>
        </output>
      );
    case 'same':
      return (
        <output className="mt-3 block border-t pt-3 text-sm">{t('page.secondSame', { model: model.label })}</output>
      );
    case 'refused':
      return (
        <div className="mt-3 border-t pt-3">
          <AskNotice text={t('problem.refused')} />
        </div>
      );
    case 'problem':
      return (
        <div className="mt-3 border-t pt-3">
          <AskProblem
            problem={shownProblem(state.problem)}
            who={whoOf(model)}
            onAgain={ask}
            onClose={close}
            hasWords={false}
          />
        </div>
      );
    case 'ok': {
      const { family, cls } = state.mark;
      return (
        <div className="mt-3 border-t pt-3">
          <p className="text-sm font-semibold">{t('explain:secondLabel')}</p>
          <p lang={to} className="mt-1 text-lg whitespace-pre-line wrap-anywhere">
            {state.text}
          </p>
          <ModelLine who={state.mark} info={tutor.infoOf({ family, cls, move: 'second-translation', lang: to })} />
        </div>
      );
    }
  }
}
