/** "Add a connection": OpenRouter and Mistral first, then every other way. */
import { useTranslation } from 'react-i18next';

import { BackRow, StepRow } from './ai-parts';
import { ProviderWays, type ProviderWaysProps } from './ai-provider-ways';

export interface AddWaysProps extends Pick<ProviderWaysProps, 'isLeaving' | 'onSignIn' | 'onMistral'> {
  /** A phone has no program that runs a model. */
  isPhone: boolean;
  onOpen: (way: 'local' | 'key' | 'address') => void;
  /** null: nothing is behind this step. */
  onBack: (() => void) | null;
}

export function AddWays({ isPhone, isLeaving, onSignIn, onMistral, onOpen, onBack }: AddWaysProps) {
  const { t } = useTranslation('ai');
  return (
    <>
      {onBack !== null && <BackRow label={t('add.backToRole')} onBack={onBack} />}
      <ProviderWays isMain hasLimit isLeaving={isLeaving} onSignIn={onSignIn} onMistral={onMistral} />
      <div className="mt-4">
        {!isPhone && <StepRow className="max-sm:hidden" title={t('add.local')} note={t('add.localBody')} onOpen={() => onOpen('local')} />}
        <StepRow title={t('add.key')} note={t('add.keyBody')} onOpen={() => onOpen('key')} />
        <StepRow title={t('add.address')} note={t('add.addressBody')} onOpen={() => onOpen('address')} />
      </div>
    </>
  );
}
