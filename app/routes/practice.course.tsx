import { useTranslation } from 'react-i18next';

export default function PracticeCourseRoute() {
  const { t } = useTranslation('course');
  return <h2 className="font-display text-base font-semibold">{t('allUnits')}</h2>;
}
