/** A talk that looks like a page of a play: a name, a line, a name, a line. */
import { useEffect, useRef } from 'react';
import { Check, MessageCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import type { Scene, SceneGoal } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import { pickGloss, type LearnerSetup, type ShownGloss } from '../learner/learner-setup';
import { sectionPath } from '../plan/sections';
import { AfterAnswer } from '../session/after-answer';
import { ExerciseView } from '../session/exercise/exercise-view';
import { TaskHead } from '../session/task-head';
import { useLineInView } from '../session/use-line-in-view';
import { VerdictNote } from '../session/verdict';
import { AnswerLine } from '../text/target-text';
import { FOCAL_PANEL } from '../ui/panel';
import { RailCard } from '../ui/rail-card';
import { ScriptLine } from './script-line';
import { GoalCount, GoalsAfter } from './talk-goals';
import { SceneCard, TalkLayout } from './talk-layout';
import { useScene, type SceneTalk } from './use-scene';

function Goals({
  goals,
  talk,
  explainIn,
}: {
  goals: readonly SceneGoal[];
  talk: SceneTalk;
  explainIn: LearnerSetup['explainIn'];
}) {
  const { t } = useTranslation('talk');
  return (
    <RailCard title={t('phrases')} badge={<GoalCount said={talk.said.length} total={goals.length} />}>
      <ul className="grid gap-2">
        {goals.map((goal) => (
          <li key={goal.id}>
            <label className="relative flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border bg-surface-subtle px-3.5 py-2.5 has-checked:border-success-border has-checked:bg-success-subtle has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50">
              <input
                type="checkbox"
                checked={talk.said.includes(goal)}
                onChange={(event) => talk.tick(goal.id, event.target.checked)}
                className="peer size-5 shrink-0 cursor-pointer appearance-none rounded-sm border border-border-strong bg-card outline-none checked:border-success"
              />
              <Check
                aria-hidden="true"
                className="pointer-events-none invisible absolute left-4 size-4 text-success peer-checked:visible"
              />
              <span className="min-w-0 text-sm">{goal.say[explainIn]}</span>
            </label>
          </li>
        ))}
      </ul>
    </RailCard>
  );
}

const SAID = 'mt-1 font-mono text-lg leading-snug wrap-anywhere';

function LineGloss({ gloss }: { gloss: ShownGloss | null }) {
  if (gloss === null) return null;
  return (
    <p lang={gloss.lang} className="mt-0.5 text-sm text-muted-foreground">
      {gloss.text}
    </p>
  );
}

function PartnerLine({ scene, index, setup }: { scene: Scene; index: number; setup: LearnerSetup }) {
  const turn = scene.turns[index];
  if (turn === undefined) return null;
  return (
    <li>
      <ScriptLine isOwn={false} icon={MessageCircle} name={scene.partner.name}>
        <p lang={scene.lang} className={SAID}>
          {turn.partner}
        </p>
        <LineGloss gloss={pickGloss(turn.gloss, setup)} />
      </ScriptLine>
    </li>
  );
}

function SceneEnd({
  scene,
  said,
  setup,
  onAgain,
}: {
  scene: Scene;
  said: readonly SceneGoal[];
  setup: LearnerSetup;
  onAgain: () => void;
}) {
  const { t } = useTranslation('talk');
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headRef.current?.focus({ preventScroll: true });
    headRef.current?.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <div className={cn(FOCAL_PANEL, 'mt-4 max-w-3xl')}>
      <h2
        ref={headRef}
        tabIndex={-1}
        className="scroll-mt-20 font-display text-[1.75rem] leading-tight font-semibold tracking-tight outline-none"
      >
        {t('endTitle', { used: said.length, total: scene.goals.length })}
      </h2>
      <GoalsAfter scene={scene} used={said.map(({ id }) => id)} explainIn={setup.explainIn} />
      <div className="mt-6 flex flex-wrap gap-2">
        <Button asChild className="h-11 px-4 max-sm:flex-1">
          <Link to={sectionPath('talk')}>{t('backToPractice')}</Link>
        </Button>
        <Button type="button" variant="outline" className="h-11 px-4 max-sm:flex-1" onClick={onAgain}>
          {t('again')}
        </Button>
      </div>
    </div>
  );
}

function YourLine({
  talk,
  content,
  setup,
  scene,
}: {
  talk: SceneTalk;
  content: LanguageContent;
  setup: LearnerSetup;
  scene: Scene;
}) {
  const { t } = useTranslation('talk');
  const { state, task } = talk;
  const { shown } = state;
  const { lineRef } = useLineInView({
    lineId: `${state.index}`,
    isFirst: state.index === 0,
    hasLead: true,
    isAnswered: shown !== null,
  });

  if (task === null) return null;
  return (
    <section ref={lineRef} aria-label={t('you')} className="mt-6 border-t pt-5">
      <TaskHead task={task} lang={content.lang} from={t('turn', { n: state.index + 1, total: scene.turns.length })} />
      <ExerciseView
        task={task}
        shown={shown}
        isHinted={state.isHinted}
        nudge={state.nudge}
        seed={scene.id}
        lang={content.lang}
        setup={setup}
        onCheck={talk.check}
        onHint={talk.hint}
        onReveal={talk.reveal}
      />
      <div aria-live="polite" className={shown === null ? undefined : 'mt-5'}>
        {shown !== null && <VerdictNote shown={shown} task={task} content={content} setup={setup} readBack={null} />}
      </div>
      {shown !== null && (
        <AfterAnswer
          shown={shown}
          task={task}
          lang={content.lang}
          onNext={() => talk.goOn(shown.kind === 'right')}
          onJudge={talk.goOn}
          onRedo={talk.redo}
        />
      )}
    </section>
  );
}

export interface SceneDialogueProps {
  scene: Scene;
  content: LanguageContent;
  setup: LearnerSetup;
  onAgain: () => void;
}

/** The written talk. The learner fills their own lines, and the partner answers with fixed ones. */
export function SceneDialogue({ scene, content, setup, onAgain }: SceneDialogueProps) {
  const { t } = useTranslation('talk');
  const talk = useScene({ scene, content, setup });
  const { state, said, task } = talk;
  const { lines, index, attempt } = state;
  if (task === null) return <SceneEnd scene={scene} said={said} setup={setup} onAgain={onAgain} />;
  return (
    // The browser would hold on to the text at the end of the page, and so push the words of the partner out of sight.
    // The room under the page of a phone lets the line of the learner move above the keyboard.
    <div className="pb-[30vh] [overflow-anchor:none] lg:pb-8">
      <TalkLayout
        rail={
          <>
            <SceneCard setting={scene.setting[setup.explainIn]}>
              <p className="mt-3 text-sm text-muted-foreground">{t('written', { name: scene.partner.name })}</p>
            </SceneCard>
            <Goals goals={scene.goals} talk={talk} explainIn={setup.explainIn} />
          </>
        }
      >
        <ol aria-label={t('scriptLabel')} aria-live="polite" className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {lines.map((line, at) => (
            <li key={line.id}>
              <ol className="grid grid-cols-[minmax(0,1fr)] gap-3">
                <PartnerLine scene={scene} index={at} setup={setup} />
                <li>
                  <ScriptLine isOwn name={t('you')}>
                    <p className={SAID}>
                      <AnswerLine parts={line.parts} lang={scene.lang} />
                    </p>
                    <LineGloss gloss={line.gloss} />
                  </ScriptLine>
                </li>
              </ol>
            </li>
          ))}
          <PartnerLine scene={scene} index={index} setup={setup} />
        </ol>
        <YourLine key={`${index}:${attempt}`} talk={talk} content={content} setup={setup} scene={scene} />
      </TalkLayout>
    </div>
  );
}
