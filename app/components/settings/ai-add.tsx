/** "Add a connection": the four ways, the easy one first with the only filled button. */
import { useTranslation } from 'react-i18next';

import { useMoney } from '#app/components/own-course/use-format';
import { KEY_LIMIT_USD } from '#app/lib/own-course/model-choice';
import { BackRow, StepRow, WideButton } from './ai-parts';

export interface AddWaysProps {
  /** A phone has no program that runs a model. */
  isPhone: boolean;
  isLeaving: boolean;
  onSignIn: () => void;
  onOpen: (way: 'local' | 'key' | 'address') => void;
  /** null: nothing is behind this step. */
  onBack: (() => void) | null;
}

export function AddWays({ isPhone, isLeaving, onSignIn, onOpen, onBack }: AddWaysProps) {
  const { t } = useTranslation('ai');
  const money = useMoney();
  return (
    <>
      {onBack !== null && <BackRow label={t('add.backToRole')} onBack={onBack} />}
      <p className="-mt-2 text-sm text-muted-foreground">{t('add.intro')}</p>
      <div className="mt-4 mb-4 rounded-xl border border-border-strong bg-card p-4 shadow-xs">
        <p className="font-semibold">{t('add.signIn')}</p>
        <p className="mt-1 text-sm">{t('add.signInBody')}</p>
        <WideButton className="mt-3" pending={isLeaving} onClick={onSignIn}>
          {t('add.signIn')}
        </WideButton>
        <p className="mt-2 text-xs text-muted-foreground">{t('add.signInLimit', { limit: money(KEY_LIMIT_USD) })}</p>
      </div>
      {!isPhone && <StepRow className="max-sm:hidden" title={t('add.local')} note={t('add.localBody')} onOpen={() => onOpen('local')} />}
      <StepRow title={t('add.key')} note={t('add.keyBody')} onOpen={() => onOpen('key')} />
      <StepRow title={t('add.address')} note={t('add.addressBody')} onOpen={() => onOpen('address')} />
    </>
  );
}
