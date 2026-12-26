import { useTranslation } from 'react-i18next';

export default function PracticeSessionRoute() {
  const { t } = useTranslation('session');
  return <h2 className="font-display text-base font-semibold">{t('endPage')}</h2>;
}
