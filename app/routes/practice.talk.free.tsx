import { pageMeta } from '#app/components/practice/page-meta';
import { FreeTalkScreen } from '#app/components/practice/talk/free-talk-screen';

export const meta = pageMeta({ title: 'talk:metaTitle', description: 'talk:metaDescription' });

export default function PracticeFreeTalkRoute() {
  return <FreeTalkScreen />;
}
