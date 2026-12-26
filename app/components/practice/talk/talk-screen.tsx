import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { SceneTalkSlot } from '#app/components/model/scene-talk-slot';
import { Button } from '#app/components/ui/button';
import { LANGS, type Lang } from '#app/lib/lang';
import type { Scene } from '#app/lib/tutor/types';
import { coursePackOf, type LanguageContent } from '../content/language-content';
import { useCourseArrival, useLanguageContent } from '../content/use-language-content';
import { CourseNotice } from '../course/course-notice';
import { setupFor, type LearnerSetup } from '../learner/learner-setup';
import { useLearner } from '../learner/use-learner';
import { ContentLoading } from '../ui/content-loading';
import { PageTitle } from '../ui/page-title';
import { RuledLines } from '../ui/ruled';
import { SceneDialogue } from './scene-dialogue';

function NoScene() {
  const { t } = useTranslation('talk');
  return (
    <>
      <h2 className="font-display text-[1.375rem] font-semibold tracking-tight">{t('notFoundTitle')}</h2>
      <p className="mt-2 text-muted-foreground">{t('notFoundBody')}</p>
      <Button asChild variant="outline" className="mt-5 h-11 px-4">
        <Link to="/practice">{t('backToPractice')}</Link>
      </Button>
    </>
  );
}

function SceneView({ scene, content, setup }: { scene: Scene; content: LanguageContent; setup: LearnerSetup }) {
  const { t } = useTranslation('talk');
  const [round, setRound] = useState(0);
  const { explainIn } = setup;
  return (
    <>
      <PageTitle backTo="/practice" backLabel={t('back')}>
        {scene.title[explainIn]}
      </PageTitle>
      <p className="mt-3 max-w-[60ch] text-[1.0625rem]">{scene.setting[explainIn]}</p>
      <SceneTalkSlot scene={scene}>
        <SceneDialogue
          key={round}
          scene={scene}
          content={content}
          setup={setup}
          onAgain={() => setRound((count) => count + 1)}
        />
      </SceneTalkSlot>
    </>
  );
}

function SceneOf({ sceneId, lang, setup }: { sceneId: string; lang: Lang; setup: LearnerSetup }) {
  const loaded = useLanguageContent(lang);
  const { content, reload } = loaded;
  useCourseArrival(loaded);
  if (content === null) return <ContentLoading />;
  if (content.course.state !== 'ready') return <CourseNotice content={content} onReload={reload} />;
  const scene = (coursePackOf(content)?.scenes ?? []).find((candidate) => candidate.id === sceneId);
  return scene === undefined ?
      <NoScene />
    : <SceneView scene={scene} content={content} setup={setupFor(setup, lang)} />;
}

export function TalkScreen({ sceneId }: { sceneId: string }) {
  const setup = useLearner();
  // The id of a scene starts with its language, as the id of a unit does.
  const lang = LANGS.find((candidate) => sceneId.startsWith(`${candidate}.`)) ?? setup?.lang ?? null;
  return (
    <div className="mx-auto w-full max-w-[42rem]">
      {setup === null && <RuledLines />}
      {setup !== null &&
        (lang === null ? <NoScene /> : <SceneOf key={sceneId} sceneId={sceneId} lang={lang} setup={setup} />)}
    </div>
  );
}
