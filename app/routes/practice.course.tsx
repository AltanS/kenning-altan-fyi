import { Navigate } from 'react-router';

import { pageMeta } from '#app/components/practice/page-meta';
import { sectionPath } from '#app/components/practice/plan/sections';

export const meta = pageMeta({ title: 'course:metaTitle', description: 'course:metaDescription' });

/** The course is the Grammar section of Practice now. A kept link still leads there. */
export default function PracticeCourseRoute() {
  return <Navigate to={sectionPath('grammar')} replace />;
}
