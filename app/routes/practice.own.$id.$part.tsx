import type { Route } from './+types/practice.own.$id.$part';
import { OwnPartScreen } from '#app/components/practice/own/own-part-screen';
import { pageMeta } from '#app/components/practice/page-meta';

export const meta = pageMeta({ title: 'own:partMetaTitle', description: 'own:partMetaDescription' });

export default function OwnPartRoute({ params }: Route.ComponentProps) {
  return <OwnPartScreen courseId={params.id} partId={params.part} />;
}
