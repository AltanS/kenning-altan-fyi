import { useTranslation } from 'react-i18next';

import { shareProblemKey } from '#app/lib/shared-courses/messages';
import type { SendOutcome } from '#app/lib/shared-courses/send-course';

/** One sentence for each way the course was not taken, and the one for a course that is public already. */
export function ShareError({ outcome }: { outcome: Exclude<SendOutcome, { kind: 'waiting' }> }) {
  const { t } = useTranslation('shared');
  if (outcome.kind === 'public') return <span>{t('shareSame')}</span>;
  if (outcome.kind === 'too-large') return <span>{t('shareTooBig', { size: outcome.size })}</span>;
  if (outcome.kind === 'faults') return <span>{t('shareFaults', { count: outcome.count })}</span>;
  return <span>{t(shareProblemKey(outcome.problem))}</span>;
}
