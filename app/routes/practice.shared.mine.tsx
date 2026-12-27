import { pageMeta } from '#app/components/practice/page-meta';
import { MineScreen } from '#app/components/shared-courses/mine-screen';

export const meta = pageMeta({ title: 'shared:metaTitle', description: 'shared:metaDescription' });

export default function PracticeSharedMineRoute() {
  return <MineScreen />;
}
