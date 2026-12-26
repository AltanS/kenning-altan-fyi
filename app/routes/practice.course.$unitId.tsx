import type { Route } from './+types/practice.course.$unitId';
import { UnitScreen } from '#app/components/practice/course/unit-screen';

export default function PracticeUnitRoute({ params }: Route.ComponentProps) {
  return <UnitScreen unitId={params.unitId} />;
}
