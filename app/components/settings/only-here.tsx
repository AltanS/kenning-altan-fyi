import { useTranslation } from 'react-i18next';

export interface Refused {
  tooLong: number;
  unreadable: number;
}

/** What the server does not take, and why. These rows are on this device and nowhere else. */
export function RefusedRows({ refused }: { refused: Refused }) {
  const { t } = useTranslation('settings');
  if (refused.tooLong + refused.unreadable === 0) return null;
  return (
    <div className="flex flex-col gap-1 text-sm">
      {refused.tooLong > 0 && <p>{t('refusedTooLong', { count: refused.tooLong })}</p>}
      {refused.unreadable > 0 && <p>{t('refusedUnreadable', { count: refused.unreadable })}</p>}
    </div>
  );
}
