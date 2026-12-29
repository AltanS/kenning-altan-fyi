import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { whoOf } from '#app/components/model/model-line';
import { useTutorServices } from '#app/components/model/tutor-services';
import { Button } from '#app/components/ui/button';
import { LANGS, type Lang } from '#app/lib/lang';
import type { Scene } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { coursePackOf, type LanguageContent } from '../content/language-content';
import { useCourseArrival, useLanguageContent } from '../content/use-language-content';
import { CourseNotice } from '../course/course-notice';
import { setupFor, type LearnerSetup } from '../learner/learner-setup';
import { useLearner } from '../learner/use-learner';
import { sectionPath } from '../plan/sections';
import { languageName } from '../text/language-name';
import { ContentLoading } from '../ui/content-loading';
import { PageTitle } from '../ui/page-title';
import { FOCAL_PANEL, WIDE_PAGE } from '../ui/panel';
import { RuledLines } from '../ui/ruled';
import { SceneDialogue } from './scene-dialogue';
import { SceneStart } from './scene-start';
import { GoalsAhead } from './talk-goals';
import { SceneCard, TalkLayout } from './talk-layout';
import { TalkRun } from './talk-run';
import { useTalkPage } from './use-talk-page';

function NoScene() {
  const { t } = useTranslation('talk');
  return (
    <div className={cn(FOCAL_PANEL, 'max-w-3xl')}>
      <h2 className="font-display text-[1.375rem] font-semibold tracking-tight">{t('notFoundTitle')}</h2>
      <p className="mt-2 text-muted-foreground">{t('notFoundBody')}</p>
      <Button asChild variant="outline" className="mt-5 h-11 px-4">
        <Link to={sectionPath('talk')}>{t('backToPractice')}</Link>
      </Button>
    </div>
  );
}

interface SceneViewProps {
  scene: Scene;
  content: LanguageContent;
  setup: LearnerSetup;
}

/** A scene has a written dialogue, and with a model a talk. The learner chooses, unless a talk is under way. */
function SceneTalk({ scene, content, setup }: SceneViewProps) {
  const { i18n } = useTranslation();
  const { tutor } = useTutorServices();
  const { id: sceneId, lang } = scene;
  const page = useTalkPage((anchor) => anchor.kind === 'scene' && anchor.sceneId === sceneId);
  const { model, talk } = page;
  const [isWritten, setWritten] = useState(false);
  const [round, setRound] = useState(0);
  const { explainIn } = setup;

  if (talk instanceof Object) {
    return (
      <TalkRun
        key={talk.round}
        anchor={talk.anchor}
        draft={talk.draft}
        model={talk.model}
        scene={scene}
        explainIn={explainIn}
        onAgain={() => page.start(talk.anchor)}
        onNoModel={page.leave}
      />
    );
  }
  const isLoading = model === undefined || talk === undefined;
  if (!isLoading && (model === null || isWritten)) {
    return (
      <SceneDialogue
        key={round}
        scene={scene}
        content={content}
        setup={setup}
        onAgain={() => setRound((count) => count + 1)}
      />
    );
  }
  return (
    <TalkLayout
      rail={
        <>
          <SceneCard setting={scene.setting[explainIn]} />
          <GoalsAhead scene={scene} explainIn={explainIn} />
        </>
      }
    >
      {isLoading || model === null ?
        <RuledLines />
      : <SceneStart
          partner={scene.partner.name}
          language={languageName(lang, i18n.language)}
          who={whoOf(model)}
          info={tutor.infoOf({ family: model.family, cls: model.cls, move: 'talk-scene', lang })}
          onStart={() => page.start({ kind: 'scene', lang, sceneId })}
          onWritten={() => setWritten(true)}
        />
      }
    </TalkLayout>
  );
}

function SceneView(props: SceneViewProps) {
  const { t } = useTranslation('talk');
  return (
    <>
      <PageTitle backTo={sectionPath('talk')} backLabel={t('back')}>
        {props.scene.title[props.setup.explainIn]}
      </PageTitle>
      <SceneTalk {...props} />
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
    <div className={WIDE_PAGE}>
      {setup === null && <RuledLines />}
      {setup !== null &&
        (lang === null ? <NoScene /> : <SceneOf key={sceneId} sceneId={sceneId} lang={lang} setup={setup} />)}
    </div>
  );
}
