import type { Route } from './+types/practice.own.$id.dialogue';
import { OwnDialogueScreen } from '#app/components/practice/own/own-dialogue-screen';
import { pageMeta } from '#app/components/practice/page-meta';

export const meta = pageMeta({ title: 'own:dialogueMetaTitle', description: 'own:dialogueMetaDescription' });

export default function OwnDialogueRoute({ params }: Route.ComponentProps) {
  return <OwnDialogueScreen courseId={params.id} />;
}
