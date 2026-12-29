import { Navigate } from 'react-router';

import type { Route } from './+types/vocabulary.$topic';
import { pageMeta } from '#app/components/practice/page-meta';
import { PlanScreen } from '#app/components/practice/plan/plan-screen';
import { sectionPath } from '#app/components/practice/plan/sections';
import { topicById } from '#app/components/practice/vocab/topics';
import type { TitleHandle } from '#app/lib/route-title';

export const handle = { titleKey: 'practice:section.vocabulary' } satisfies TitleHandle;
export const meta = pageMeta({ title: 'practice:section.vocabulary', description: 'practice:vocab.body' });

export default function VocabularyTopicRoute({ params }: Route.ComponentProps) {
  const topic = topicById(params.topic);
  if (topic === null) return <Navigate to={sectionPath('vocabulary')} replace />;
  return <PlanScreen section="vocabulary" topic={topic} />;
}
