import { useTranslation } from 'react-i18next';

export default function PracticeTalkRoute() {
  const { t } = useTranslation('talk');
  return <h2 className="font-display text-base font-semibold">{t('goal')}</h2>;
}
