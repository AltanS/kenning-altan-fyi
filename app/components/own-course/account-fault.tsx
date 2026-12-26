/** Why the account did not connect, in our own words. */
import { useTranslation } from 'react-i18next';

import type { MakerProblem } from '#app/lib/own-course/problem';

export function AccountFault({ problem }: { problem: MakerProblem | 'offline' | null }) {
  const { t } = useTranslation('settings');
  if (problem === null) return null;
  const isOffline = problem === 'network' || problem === 'offline';
  return (
    <p role="alert" className="mt-2 text-sm">
      {isOffline ? t('modelOffline') : t('modelFailed')}
    </p>
  );
}
