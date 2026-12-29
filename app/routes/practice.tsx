import { pageMeta } from '#app/components/practice/page-meta';
import { PlanScreen } from '#app/components/practice/plan/plan-screen';
import type { TitleHandle } from '#app/lib/route-title';

export const handle = { titleKey: 'practice:section.today' } satisfies TitleHandle;
export const meta = pageMeta({ title: 'practice:metaTitle', description: 'practice:metaDescription' });

export default function PracticeRoute() {
  return <PlanScreen section="today" />;
}
