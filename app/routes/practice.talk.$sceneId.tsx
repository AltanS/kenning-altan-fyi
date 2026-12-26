import type { Route } from './+types/practice.talk.$sceneId';
import { pageMeta } from '#app/components/practice/page-meta';
import { TalkScreen } from '#app/components/practice/talk/talk-screen';

export const meta = pageMeta({ title: 'talk:metaTitle', description: 'talk:metaDescription' });

export default function PracticeTalkRoute({ params }: Route.ComponentProps) {
  return <TalkScreen sceneId={params.sceneId} />;
}
