/** What the learner wants to say in a scene: during the talk with a line to use, after it as two lists. */
import { Check, MessageCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { QuietButton } from '#app/components/model/quiet-button';
import type { ExplainLang } from '#app/lib/lang';
import type { Scene, SceneGoal } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { Target } from '../text/target-text';
import { Panel } from '../ui/panel';
import { RailCard } from '../ui/rail-card';
import { Section } from '../ui/section';
import { TONE_BOX } from '../ui/tones';

const GOAL = 'flex items-start gap-3 rounded-xl px-3.5 py-3';
const OPEN = 'border bg-surface-subtle';

/** An empty box, or a full one with a check. */
function GoalMark({ isSaid }: { isSaid: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'mt-0.5 grid size-5 shrink-0 place-items-center rounded-sm border bg-card',
        isSaid ? 'border-success text-success' : 'border-border-strong',
      )}
    >
      {isSaid && <Check className="size-3.5" />}
    </span>
  );
}

export interface TalkGoalsProps {
  scene: Scene;
  used: readonly string[];
  explainIn: ExplainLang;
  onUse: (line: string) => void;
}

/** "2 / 5", beside the title of the goals. */
export function GoalCount({ said, total }: { said: number; total: number }) {
  return (
    <span className="text-xs font-semibold whitespace-nowrap text-muted-foreground tabular-nums">
      {said} / {total}
    </span>
  );
}

/** During the talk. On a phone it is folded, so that the talk itself is in sight. */
export function TalkGoals({ scene, used, explainIn, onUse }: TalkGoalsProps) {
  const { t } = useTranslation('talk');
  return (
    <RailCard title={t('phrases')} badge={<GoalCount said={used.length} total={scene.goals.length} />}>
      <ul className="grid gap-2">
        {scene.goals.map((goal) => {
          const isUsed = used.includes(goal.id);
          return (
            <li key={goal.id} className={cn(GOAL, isUsed ? TONE_BOX.success : OPEN)}>
              <GoalMark isSaid={isUsed} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-muted-foreground">{goal.say[explainIn]}</span>
                <Target lang={scene.lang} className="block wrap-anywhere">
                  {goal.model}
                </Target>
                {isUsed && <span className="sr-only">{t('said')}</span>}
                <QuietButton aria-label={`${t('useLine')}: ${goal.model}`} onClick={() => onUse(goal.model)}>
                  {t('useLine')}
                </QuietButton>
              </span>
            </li>
          );
        })}
      </ul>
    </RailCard>
  );
}

/** Before the talk: what there will be to say, without the lines for it. */
export function GoalsAhead({ scene, explainIn }: Pick<TalkGoalsProps, 'scene' | 'explainIn'>) {
  const { t } = useTranslation('talk');
  return (
    <Panel title={t('phrases')}>
      <ul className="grid gap-2">
        {scene.goals.map((goal) => (
          <li key={goal.id} className={cn(GOAL, OPEN)}>
            <MessageCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 text-sm">{goal.say[explainIn]}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

interface GoalLinesProps {
  title: string;
  /** Over lines that the learner has not said. */
  note?: string;
  isSaid: boolean;
  goals: readonly SceneGoal[];
  scene: Scene;
  explainIn: ExplainLang;
}

function GoalLines({ title, note, isSaid, goals, scene, explainIn }: GoalLinesProps) {
  if (goals.length === 0) return null;
  return (
    <Section title={title}>
      {note !== undefined && <p className="mb-2 text-sm text-muted-foreground">{note}</p>}
      <ul className="grid gap-2">
        {goals.map((goal) => (
          <li key={goal.id} className={cn(GOAL, isSaid ? TONE_BOX.success : OPEN)}>
            {/* Nothing can be ticked here, so an open one has no empty box. */}
            {isSaid ?
              <GoalMark isSaid />
            : <MessageCircle aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted-foreground" />}
            <span className="min-w-0 flex-1">
              <Target lang={scene.lang} className="block wrap-anywhere">
                {goal.model}
              </Target>
              <span className="block text-sm text-muted-foreground">{goal.say[explainIn]}</span>
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** After the talk: what was said, and what is still to try. */
export function GoalsAfter({ scene, used, explainIn }: Omit<TalkGoalsProps, 'onUse'>) {
  const { t } = useTranslation('talk');
  const isUsed = ({ id }: SceneGoal): boolean => used.includes(id);
  return (
    <>
      <GoalLines title={t('endUsed')} isSaid goals={scene.goals.filter(isUsed)} scene={scene} explainIn={explainIn} />
      <GoalLines
        title={t('endTry')}
        note={t('lineFor')}
        isSaid={false}
        goals={scene.goals.filter((goal) => !isUsed(goal))}
        scene={scene}
        explainIn={explainIn}
      />
    </>
  );
}
