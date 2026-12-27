/** What a check of an address has said, under the form that asked. */
import { useTranslation } from 'react-i18next';

import type { ProviderId } from '#app/lib/ai/model/port';
import { problemLine } from './ai-connection-state';
import { Warn } from './ai-parts';
import { useAiText } from './use-ai-text';
import type { Attempt } from './use-attempt';

export function AfterCheck({ attempt, name, provider }: { attempt: Attempt; name: string; provider: ProviderId }) {
  const { t } = useTranslation('ai');
  const text = useAiText();
  if (attempt.at === 'empty') return <Warn isAlert>{t('local.noModels', { name })}</Warn>;
  if (attempt.at !== 'failed') return null;
  const named = attempt.connection ?? { provider, baseUrl: null, label: name, place: 'address' as const };
  const { words, how } = problemLine(named, attempt.problem);
  return (
    <>
      <Warn isAlert>{text.words(words)}</Warn>
      {how !== undefined && <p className="mt-1 pl-6 text-sm text-muted-foreground">{text.words(how)}</p>}
    </>
  );
}

/** Whether the next step is a question of the browser and not another check. */
export function needsPermission(attempt: Attempt): attempt is Extract<Attempt, { at: 'failed' }> {
  return attempt.at === 'failed' && attempt.problem === 'permission-needed' && attempt.connection !== null;
}
