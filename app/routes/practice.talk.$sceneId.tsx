import type { Route } from './+types/practice.talk.$sceneId';
import { TalkScreen } from '#app/components/practice/talk/talk-screen';

export default function PracticeTalkRoute({ params }: Route.ComponentProps) {
  return <TalkScreen sceneId={params.sceneId} />;
}
