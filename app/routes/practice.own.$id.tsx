import type { Route } from './+types/practice.own.$id';
import { OwnCourseScreen } from '#app/components/practice/own/own-course-screen';
import { pageMeta } from '#app/components/practice/page-meta';

export const meta = pageMeta({ title: 'own:courseMetaTitle', description: 'own:courseMetaDescription' });

export default function OwnCourseRoute({ params }: Route.ComponentProps) {
  return <OwnCourseScreen courseId={params.id} />;
}
