import { useTranslation } from 'react-i18next';

export default function PracticeRoute() {
  const { t } = useTranslation('practice');
  return <h2 className="font-display text-base font-semibold">{t('comingBack')}</h2>;
}
