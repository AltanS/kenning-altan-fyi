/** OpenRouter and Mistral: the two ways to a model for a learner who has none. The same two cards on every screen. */
import { KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useMoney } from '#app/components/own-course/use-format';
import { KEY_LIMIT_USD } from '#app/lib/own-course/model-choice';
import { cn } from '#app/lib/utils';
import { primaryCloudProviders } from './ai-connection-state';
import { providerName } from './ai-names';
import { WayCard, WideButton } from './ai-parts';

export interface ProviderWaysProps {
  /** The first of the two has the filled button of the screen. */
  isMain: boolean;
  /** Also says what we suggest that a key of OpenRouter may spend. */
  hasLimit?: boolean;
  /** Side by side where there is room. */
  isWide?: boolean;
  /** The page is on its way to OpenRouter. */
  isLeaving: boolean;
  onSignIn: () => void;
  onMistral: () => void;
}

export function ProviderWays({ isMain, hasLimit = false, isWide = false, isLeaving, onSignIn, onMistral }: ProviderWaysProps) {
  const { t, i18n } = useTranslation('ai');
  const money = useMoney();
  return (
    <div className="grid gap-3">
      <p className="flex items-start gap-2.5 rounded-lg border bg-surface-subtle px-3 py-2.5 text-sm">
        <KeyRound aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span className="min-w-0">{t('provider.noAccount')}</span>
      </p>
      <div className={cn('grid gap-3', isWide && 'sm:grid-cols-2')}>
        {primaryCloudProviders(i18n.language).map((provider, at) => {
          const isFirst = isMain && at === 0;
          const variant = isFirst ? 'default' : 'outline';
          if (provider === 'mistral') {
            return (
              <WayCard key={provider} title={providerName(provider)} lines={[t('provider.mistral'), t('provider.mistralGoes')]} isMain={isFirst}>
                <WideButton variant={variant} onClick={onMistral}>
                  {t('provider.mistralGet')}
                </WideButton>
              </WayCard>
            );
          }
          const lines = [t('provider.openrouter'), t('provider.openrouterGoes')];
          const limit = hasLimit ? [t('provider.openrouterLimit', { limit: money(KEY_LIMIT_USD) })] : [];
          return (
            <WayCard key={provider} title={providerName(provider)} lines={[...lines, ...limit]} isMain={isFirst}>
              <WideButton variant={variant} pending={isLeaving} onClick={onSignIn}>
                {t('provider.openrouterGet')}
              </WideButton>
            </WayCard>
          );
        })}
      </div>
    </div>
  );
}
