/** A talk that looks like a page of a play: a name, a line, a name, a line. */
import { useEffect, useRef, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import type { Scene, SceneGoal } from '#app/lib/tutor/types';
import type { LanguageContent } from '../content/language-content';
import { pickGloss, type LearnerSetup, type ShownGloss } from '../learner/learner-setup';
import { AfterAnswer } from '../session/after-answer';
import { ExerciseView } from '../session/exercise/exercise-view';
import { taskText } from '../session/task-text';
import { useLineInView } from '../session/use-line-in-view';
import { VerdictNote } from '../session/verdict';
import { AnswerLine, Target } from '../text/target-text';
import { Section } from '../ui/section';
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
  return (
    <ul className="border-t">
      {goals.map((goal) => (
        <li key={goal.id} className="border-b">
          <label className="relative flex min-h-11 items-center gap-3 py-2.5">
            <input
              type="checkbox"
              checked={talk.said.includes(goal)}
              onChange={(event) => talk.tick(goal.id, event.target.checked)}
              className="peer size-5 shrink-0 appearance-none rounded-xs border border-brand-ink outline-offset-2"
            />
            <Check
              aria-hidden="true"
              className="pointer-events-none invisible absolute left-0.5 size-4 peer-checked:visible"
            />
            <span className="peer-checked:text-muted-foreground">{goal.say[explainIn]}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

function ScriptLine({ who, gloss, children }: { who: string; gloss: ShownGloss | null; children: ReactNode }) {
  return (
    <li className="py-2.5">
      <p className="text-[0.8125rem] font-semibold">{who}</p>
      <p className="mt-0.5 text-lg leading-snug wrap-anywhere">{children}</p>
      {gloss !== null && (
        <p lang={gloss.lang} className="text-sm text-muted-foreground">
          {gloss.text}
        </p>
      )}
    </li>
  );
}

function PartnerLine({ scene, index, setup }: { scene: Scene; index: number; setup: LearnerSetup }) {
  const turn = scene.turns[index];
  if (turn === undefined) return null;
  return (
    <ScriptLine who={scene.partner.name} gloss={pickGloss(turn.gloss, setup)}>
      <span lang={scene.lang}>{turn.partner}</span>
    </ScriptLine>
  );
}

function GoalLines({
  title,
  goals,
  lang,
  setup,
  note,
}: {
  title: string;
  goals: readonly SceneGoal[];
  lang: Lang;
  setup: LearnerSetup;
  note?: string;
}) {
  if (goals.length === 0) return null;
  return (
    <Section title={title}>
      {note !== undefined && <p className="mb-2 text-sm text-muted-foreground">{note}</p>}
      <ul className="border-t">
        {goals.map((goal) => (
          <li key={goal.id} className="border-b py-3">
            <p>
              <Target lang={lang}>{goal.model}</Target>
            </p>
            <p className="text-sm text-muted-foreground">{goal.say[setup.explainIn]}</p>
          </li>
        ))}
      </ul>
    </Section>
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
    <div className="mt-6">
      <h2
        ref={headRef}
        tabIndex={-1}
        className="scroll-mt-20 font-display text-[1.75rem] leading-tight font-semibold tracking-tight outline-none"
      >
        {t('endTitle', { used: said.length, total: scene.goals.length })}
      </h2>
      <GoalLines title={t('endUsed')} goals={said} lang={scene.lang} setup={setup} />
      <GoalLines
        title={t('endTry')}
        goals={scene.goals.filter((goal) => !said.includes(goal))}
        lang={scene.lang}
        setup={setup}
        note={t('lineFor')}
      />
      <div className="mt-6 flex flex-wrap gap-2">
        <Button asChild className="h-11 px-4 max-sm:flex-1">
          <Link to="/practice">{t('backToPractice')}</Link>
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
  const { t, i18n } = useTranslation('talk');
  const { t: tSession } = useTranslation('session');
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
    <section ref={lineRef} aria-label={t('you')} className="border-t-2 border-brand-ink pt-3">
      <p className="flex items-baseline justify-between gap-4 text-[0.8125rem]">
        <span className="font-semibold">{t('you')}</span>
        <span className="text-muted-foreground tabular-nums">
          {t('turn', { n: state.index + 1, total: scene.turns.length })}
        </span>
      </p>
      <p className="mt-1 font-semibold">
        {taskText(task, { lang: content.lang, uiLanguage: i18n.language, t: tSession })}
      </p>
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
      <div aria-live="polite" className={shown === null ? undefined : 'mt-5 border-t pt-4'}>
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
    <div className="[overflow-anchor:none]">
      <p className="mt-2 max-w-[60ch] text-sm text-muted-foreground">{t('written', { name: scene.partner.name })}</p>
      <Section title={t('phrases')} className="mt-5">
        <Goals goals={scene.goals} talk={talk} explainIn={setup.explainIn} />
      </Section>
      <ol aria-label={t('scriptLabel')} aria-live="polite" className="mt-5">
        {lines.map((line, at) => (
          <li key={line.id}>
            <ol>
              <PartnerLine scene={scene} index={at} setup={setup} />
              <ScriptLine who={t('you')} gloss={line.gloss}>
                <AnswerLine parts={line.parts} lang={scene.lang} />
              </ScriptLine>
            </ol>
          </li>
        ))}
        <PartnerLine scene={scene} index={index} setup={setup} />
      </ol>
      <div className="mt-2 pb-[30vh]">
        <YourLine key={`${index}:${attempt}`} talk={talk} content={content} setup={setup} scene={scene} />
      </div>
    </div>
  );
}
