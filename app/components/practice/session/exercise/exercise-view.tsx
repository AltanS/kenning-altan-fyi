import type { Lang } from '#app/lib/lang';
import type { NudgeReason } from '#app/lib/tutor/types';
import type { LearnerSetup } from '../../learner/learner-setup';
import type { AnswerTask } from '../check-answer';
import type { Shown } from '../session-state';
import { rightAnswerOf } from '../written-line';
import { ChooseExercise } from './choose-exercise';
import { OrderExercise } from './order-exercise';
import { outcomeOf } from './outcome';
import { TypedExercise } from './typed-exercise';

export interface ExerciseViewProps {
  task: AnswerTask;
  shown: Shown | null;
  isHinted: boolean;
  nudge: NudgeReason | null;
  /** Fixes the order of the options. */
  seed: string;
  lang: Lang;
  setup: LearnerSetup;
  onCheck: (typed: string) => void;
  onHint: () => void;
  onReveal: () => void;
}

/**
 * What stays in the field once the answer is in: the right form when it was right, else what the learner wrote.
 * A word on its own stays as it was written, because a synonym is right too. null leaves the field as it is.
 */
function settledText({ shown, task }: { shown: Shown | null; task: AnswerTask }): string | null {
  if (shown === null || shown.kind === 'revealed') return null;
  const { feedback } = shown;
  return feedback.frame === 'right' && task.kind === 'exercise' ? feedback.right : feedback.given;
}

/** The question and its field, for every type that takes an answer. */
export function ExerciseView({
  task,
  shown,
  isHinted,
  nudge,
  seed,
  lang,
  setup,
  onCheck,
  onHint,
  onReveal,
}: ExerciseViewProps) {
  const item = task.kind === 'exercise' ? task.item : null;
  const outcome = outcomeOf(shown);
  if (item?.type === 'choose') {
    const picked = shown === null ? null : shown.feedback.given;
    return (
      <ChooseExercise
        item={item}
        lang={lang}
        setup={setup}
        seed={seed}
        picked={picked}
        rightAnswer={rightAnswerOf(task, lang)}
        onPick={onCheck}
        onReveal={onReveal}
      />
    );
  }
  if (item?.type === 'order') {
    return (
      <OrderExercise
        task={task}
        item={item}
        lang={lang}
        setup={setup}
        isHinted={isHinted}
        nudge={nudge}
        outcome={outcome}
        onCheck={onCheck}
        onHint={onHint}
        onReveal={onReveal}
      />
    );
  }
  return (
    <TypedExercise
      task={task}
      lang={lang}
      setup={setup}
      isHinted={isHinted}
      nudge={nudge}
      outcome={outcome}
      settled={settledText({ shown, task })}
      onCheck={onCheck}
      onHint={onHint}
      onReveal={onReveal}
    />
  );
}
