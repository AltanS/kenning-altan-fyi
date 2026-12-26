import { useTranslation } from 'react-i18next';

export default function CheckRoute() {
  const { t } = useTranslation('settings');
  return <h2 className="font-display text-base font-semibold">{t('device')}</h2>;
}
