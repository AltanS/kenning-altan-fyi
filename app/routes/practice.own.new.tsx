import { MakerScreen } from '#app/components/own-course/maker-screen';
import { pageMeta } from '#app/components/practice/page-meta';

export const meta = pageMeta({ title: 'own:make', description: 'own:wishHint' });

export default function MakeCourseRoute() {
  return <MakerScreen />;
}
