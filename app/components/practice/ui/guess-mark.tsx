import { useTranslation } from 'react-i18next';

/** A dashed outline: this meaning is a guess of the translation engine. */
export function GuessMark() {
  const { t } = useTranslation('session');
  return (
    <span className="inline-flex rounded-full border border-dashed px-2 py-0.5 text-xs whitespace-nowrap">
      {t('guess')}
    </span>
  );
}
