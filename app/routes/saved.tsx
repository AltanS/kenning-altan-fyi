import { useTranslation } from 'react-i18next';

export default function SavedRoute() {
  const { t } = useTranslation('notebook');
  return <h2 className="font-display text-base font-semibold">{t('saved')}</h2>;
}
