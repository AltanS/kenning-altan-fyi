import { pageMeta } from '#app/components/practice/page-meta';
import { PlanScreen } from '#app/components/practice/plan/plan-screen';
import type { TitleHandle } from '#app/lib/route-title';

export const handle = { titleKey: 'practice:section.grammar' } satisfies TitleHandle;
export const meta = pageMeta({ title: 'practice:section.grammar', description: 'practice:grammarBody' });

export default function GrammarRoute() {
  return <PlanScreen section="grammar" />;
}
