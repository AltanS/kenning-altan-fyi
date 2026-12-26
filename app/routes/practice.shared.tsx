import { pageMeta } from '#app/components/practice/page-meta';
import { ListScreen } from '#app/components/shared-courses/list-screen';

export const meta = pageMeta({ title: 'shared:metaTitle', description: 'shared:metaDescription' });

export default function PracticeSharedRoute() {
  return <ListScreen />;
}
