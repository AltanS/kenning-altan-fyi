import { pageMeta } from '#app/components/practice/page-meta';
import { CourseScreen } from '#app/components/practice/course/course-screen';

export const meta = pageMeta({ title: 'course:metaTitle', description: 'course:metaDescription' });

export default function PracticeCourseRoute() {
  return <CourseScreen />;
}
