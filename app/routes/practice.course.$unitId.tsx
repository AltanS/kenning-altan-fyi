import type { Route } from './+types/practice.course.$unitId';
import { pageMeta } from '#app/components/practice/page-meta';
import { UnitScreen } from '#app/components/practice/course/unit-screen';

export const meta = pageMeta({ title: 'course:unitMetaTitle', description: 'course:unitMetaDescription' });

export default function PracticeUnitRoute({ params }: Route.ComponentProps) {
  return <UnitScreen unitId={params.unitId} />;
}
