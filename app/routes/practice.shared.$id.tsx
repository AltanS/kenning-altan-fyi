import type { Route } from './+types/practice.shared.$id';
import { pageMeta } from '#app/components/practice/page-meta';
import { SharedCourseScreen } from '#app/components/shared-courses/course-screen';

export const meta = pageMeta({ title: 'shared:metaTitle', description: 'shared:metaDescription' });

export default function PracticeSharedCourseRoute({ params }: Route.ComponentProps) {
  return <SharedCourseScreen key={params.id} courseId={params.id} />;
}
