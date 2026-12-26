import { pageMeta } from '#app/components/practice/page-meta';
import { SessionScreen } from '#app/components/practice/session/session-screen';

export const meta = pageMeta({ title: 'session:metaTitle', description: 'session:metaDescription' });

export default function PracticeSessionRoute() {
  return <SessionScreen />;
}
