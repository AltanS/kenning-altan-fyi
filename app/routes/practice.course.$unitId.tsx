import type { Route } from './+types/practice.course.$unitId';
import { useTranslation } from 'react-i18next';

export default function PracticeUnitRoute({ params }: Route.ComponentProps) {
  const { t } = useTranslation('course');
  return <h2 className="font-display text-base font-semibold">{t('unit', { n: params.unitId })}</h2>;
}
