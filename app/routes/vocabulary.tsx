import { pageMeta } from '#app/components/practice/page-meta';
import { PlanScreen } from '#app/components/practice/plan/plan-screen';
import type { TitleHandle } from '#app/lib/route-title';

export const handle = { titleKey: 'practice:section.vocabulary' } satisfies TitleHandle;
export const meta = pageMeta({ title: 'practice:section.vocabulary', description: 'practice:vocab.body' });

export default function VocabularyRoute() {
  return <PlanScreen section="vocabulary" />;
}
