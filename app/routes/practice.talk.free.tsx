import { pageMeta } from '#app/components/practice/page-meta';
import { TalkScreen } from '#app/components/practice/talk/talk-screen';

export const meta = pageMeta({ title: 'talk:metaTitle', description: 'talk:metaDescription' });

/** The place of the free talk. Until its screen is built it says that there is no such scene, as before. */
export default function PracticeFreeTalkRoute() {
  return <TalkScreen sceneId="free" />;
}
