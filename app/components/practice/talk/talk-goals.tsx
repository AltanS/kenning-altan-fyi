/** What the learner wants to say in a scene: during the talk with a line to use, after it as two lists. */
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { QuietButton } from '#app/components/model/quiet-button';
import type { ExplainLang } from '#app/lib/lang';
import type { Scene, SceneGoal } from '#app/lib/tutor/types';
import { Target } from '../text/target-text';
import { Section } from '../ui/section';

export interface TalkGoalsProps {
  scene: Scene;
  used: readonly string[];
  explainIn: ExplainLang;
  onUse: (line: string) => void;
}

export function TalkGoals({ scene, used, explainIn, onUse }: TalkGoalsProps) {
  const { t } = useTranslation('talk');
  return (
    <section className="mt-6">
      <h3 className="text-sm font-semibold">{t('phrases')}</h3>
      <ul className="mt-2 divide-y border-y">
        {scene.goals.map((goal) => {
          const isUsed = used.includes(goal.id);
          return (
            <li key={goal.id} className="flex items-center gap-3 py-2">
              <span aria-hidden="true" className="grid size-4.5 shrink-0 place-items-center rounded-xs border">
                {isUsed && <Check className="size-3.5" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-muted-foreground">{goal.say[explainIn]}</span>
                <Target lang={scene.lang} className="block wrap-anywhere">
                  {goal.model}
                </Target>
                {isUsed && <span className="sr-only">{t('said')}</span>}
              </span>
              <QuietButton aria-label={`${t('useLine')}: ${goal.model}`} onClick={() => onUse(goal.model)}>
                {t('useLine')}
              </QuietButton>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface GoalLinesProps {
  title: string;
  /** Over lines that the learner has not said. */
  note?: string;
  goals: readonly SceneGoal[];
  scene: Scene;
  explainIn: ExplainLang;
}

function GoalLines({ title, note, goals, scene, explainIn }: GoalLinesProps) {
  if (goals.length === 0) return null;
  return (
    <Section title={title}>
      {note !== undefined && <p className="mb-2 text-sm text-muted-foreground">{note}</p>}
      <ul className="border-t">
        {goals.map((goal) => (
          <li key={goal.id} className="border-b py-3">
            <p>
              <Target lang={scene.lang}>{goal.model}</Target>
            </p>
            <p className="text-sm text-muted-foreground">{goal.say[explainIn]}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function GoalsAfter({ scene, used, explainIn }: Omit<TalkGoalsProps, 'onUse'>) {
  const { t } = useTranslation('talk');
  const isUsed = ({ id }: SceneGoal): boolean => used.includes(id);
  return (
    <>
      <GoalLines title={t('endUsed')} goals={scene.goals.filter(isUsed)} scene={scene} explainIn={explainIn} />
      <GoalLines
        title={t('endTry')}
        note={t('lineFor')}
        goals={scene.goals.filter((goal) => !isUsed(goal))}
        scene={scene}
        explainIn={explainIn}
      />
    </>
  );
}
