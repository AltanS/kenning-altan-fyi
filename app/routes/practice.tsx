import { pageMeta } from '#app/components/practice/page-meta';
import { PlanScreen } from '#app/components/practice/plan/plan-screen';

export const meta = pageMeta({ title: 'practice:metaTitle', description: 'practice:metaDescription' });

export default function PracticeRoute() {
  return <PlanScreen />;
}
