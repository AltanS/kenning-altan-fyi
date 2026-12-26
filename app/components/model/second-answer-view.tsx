import { useTranslation } from 'react-i18next';

import type { SecondAnswer } from '#app/lib/ai/contracts';
import type { Lang } from '#app/lib/lang';
import { MarkedModel } from './model-mark';
import { QuietButton } from './quiet-button';

export type SecondState =
  | { kind: 'none' }
  | { kind: 'offered' }
  | { kind: 'writing' }
  | { kind: 'ok'; text: string; unread: boolean }
  | { kind: 'same' };

/** A refused or absent answer leaves the place empty, the first answer stays alone. */
export function secondState(answer: SecondAnswer): SecondState {
  if (answer.state === 'ok') return { kind: 'ok', text: answer.result.text, unread: answer.unread };
  if (answer.state === 'same') return { kind: 'same' };
  return { kind: 'none' };
}

export interface SecondAnswerViewProps {
  state: SecondState;
  to: Lang;
  /** The waiting line comes a moment later than the reserved place. */
  isWaitingShown: boolean;
  onAsk: () => void;
}

export function SecondAnswerView({ state, to, isWaitingShown, onAsk }: SecondAnswerViewProps) {
  const { t } = useTranslation('explain');
  if (state.kind === 'none') return null;
  if (state.kind === 'offered') return <QuietButton onClick={onAsk}>{t('secondAction')}</QuietButton>;
  if (state.kind === 'writing') {
    return (
      <output className="block min-h-14 text-sm text-muted-foreground">{isWaitingShown && t('secondWriting')}</output>
    );
  }
  if (state.kind === 'same') return <p className="text-sm text-muted-foreground">{t('secondSame')}</p>;
  return (
    <div className="border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">{t('secondLabel')}</p>
        <MarkedModel unread={state.unread} />
      </div>
      <p lang={to} className="mt-1 whitespace-pre-line">
        {state.text}
      </p>
    </div>
  );
}
