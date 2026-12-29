/** /practice/own/new: one page from the wish to the course. The run of the maker says what it shows. */
import { useEffect, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';

import { useLearner } from '#app/components/practice/learner/use-learner';
import { sectionPath } from '#app/components/practice/plan/sections';
import { ContentLoading } from '#app/components/practice/ui/content-loading';
import { PageTitle } from '#app/components/practice/ui/page-title';
import { MAKE_PATH, readNewIntent } from '#app/lib/own-course/addresses';
import { maker } from '#app/lib/own-course/client';
import type { CourseModels } from '#app/lib/own-course/course-models';
import { screenOf, type MakerScreenName } from '#app/lib/own-course/maker-screen-of';
import { EMPTY_DRAFT, wishDraft } from '#app/lib/own-course/wish-draft';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import { QuestionView, RefusedView } from './ask-view';
import { OpenRun } from './open-run';
import { PasteCourse } from './paste-course';
import { PlanView } from './plan-view';
import { PlanningView } from './planning-view';
import { SavingView } from './saving-view';
import { Stages } from './stages';
import { useCourseModels } from './use-course-models';
import { useRun } from './use-maker';
import { WishForm } from './wish-form';
import { WritingView } from './writing-view';

const discard = (): void => maker.send({ type: 'discard' });

/** Back to the form, with the wish of the run in the field. */
function changeWish({ wish, size }: RunView): void {
  const { request, lang, explainIn, level } = wish;
  wishDraft.change({ request, lang, explainIn, level, size: size === 'lesson' ? size : null, isPasting: false });
  discard();
}

function PlanOfRun({ run, models }: { run: RunView; models: CourseModels }) {
  return (
    <PlanView
      run={run}
      models={models}
      onWrite={() => maker.send({ type: 'go', models: models.chosen ?? run.models, limitUsd: Math.max(run.limitUsd, models.limitUsd) })}
      onChange={() => changeWish(run)}
      onDelete={() => {
        discard();
        wishDraft.clear();
      }}
    />
  );
}

interface RunScreenProps {
  screen: Exclude<MakerScreenName, 'loading' | 'wish' | 'paste'>;
  run: RunView;
  models: CourseModels;
  /** The learner goes on with the run and does not want a new one. */
  onGoOn: () => void;
}

function RunScreen({ screen, run, models, onGoOn }: RunScreenProps) {
  switch (screen) {
    case 'open-run':
      return <OpenRun run={run} onGoOn={onGoOn} onRemove={discard} />;
    case 'planning':
      return <PlanningView run={run} onCancel={() => changeWish(run)} />;
    case 'question':
      return (
        <QuestionView
          run={run}
          onAnswer={(answer) =>
            maker.send({
              type: 'plan',
              wish: { ...run.wish, asked: { question: run.reply ?? '', answer } },
              models: models.chosen ?? run.models,
              limitUsd: models.limitUsd,
              size: run.size,
            })
          }
          onChange={() => changeWish(run)}
        />
      );
    case 'refused':
      return <RefusedView run={run} onChange={() => changeWish(run)} />;
    case 'plan':
      return <PlanOfRun run={run} models={models} />;
    case 'writing':
      return <WritingView run={run} models={models} onChange={() => changeWish(run)} />;
    case 'saving':
      return <SavingView run={run} />;
  }
}

function Body() {
  const setup = useLearner();
  const models = useCourseModels();
  const { run, isRunKnown } = useRun();
  const draft = useSyncExternalStore(wishDraft.subscribe, wishDraft.read, () => EMPTY_DRAFT);
  const navigate = useNavigate();
  const { hash } = useLocation();
  const wantsNew = readNewIntent(hash) !== null;

  // A looked-up word, or the tutor, brings a wish in the address. It moves into the field once.
  useEffect(() => {
    const intent = readNewIntent(hash);
    if (intent === null || intent.wish === null) return;
    const { wish, ...rest } = intent;
    wishDraft.change({ ...rest, request: wish, isPasting: false });
    void navigate(`${MAKE_PATH}#new=1`, { replace: true });
  }, [hash, navigate]);

  if (setup === null || models === null) return <ContentLoading />;
  const screen = screenOf({ isReady: isRunKnown, run, wantsNew, isPasting: draft.isPasting && models.reach !== 'ready' });
  const dropIntent = (): void => void navigate(MAKE_PATH, { replace: true });

  if (screen === 'paste') return <PasteCourse draft={draft} setup={setup} />;
  if (screen === 'wish') {
    return (
      <>
        <Stages screen={screen} />
        <WishForm draft={draft} setup={setup} models={models} onSent={dropIntent} />
      </>
    );
  }
  if (run === null || screen === 'loading') return <ContentLoading />;
  return (
    <>
      {/* One part that is written again has no wish and no plan of its own. */}
      {run.rewrite === null && <Stages screen={screen} />}
      <RunScreen screen={screen} run={run} models={models} onGoOn={dropIntent} />
    </>
  );
}

export function MakerScreen() {
  const { t } = useTranslation(['own', 'common']);
  const isRewrite = (useRun().run?.rewrite ?? null) !== null;
  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageTitle backTo={sectionPath('talk')} backLabel={t('common:nav.back')}>
        {t(isRewrite ? 'again' : 'make')}
      </PageTitle>
      <Body />
    </div>
  );
}
