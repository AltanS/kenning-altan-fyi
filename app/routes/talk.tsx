import { pageMeta } from '#app/components/practice/page-meta';
import { PlanScreen } from '#app/components/practice/plan/plan-screen';
import type { TitleHandle } from '#app/lib/route-title';

export const handle = { titleKey: 'practice:section.talk' } satisfies TitleHandle;
export const meta = pageMeta({ title: 'practice:section.talk', description: 'practice:talkBody' });

export default function TalkRoute() {
  return <PlanScreen section="talk" />;
}
