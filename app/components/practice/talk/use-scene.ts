import { useReducer, useState } from 'react';

import type { Scene, SceneGoal } from '#app/lib/tutor/types';
import type { LanguageContent } from '../content/language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { checkAnswer, revealAnswer, type AnswerTask } from '../session/check-answer';
import { currentEntry, openSession, REVEALED, sessionReducer, type SessionState } from '../session/session-state';
import { writtenLine } from '../session/written-line';
import { saidGoals, sceneEntries, spokenText } from './scene-script';

export interface SceneTalk {
  state: SessionState;
  /** The line the learner has to say now. null after the last one. */
  task: AnswerTask | null;
  said: SceneGoal[];
  /** The learner ticks a goal, or takes the tick off. Their word counts more than the match of the phrase. */
  tick: (goalId: string, isTicked: boolean) => void;
  check: (typed: string) => void;
  hint: () => void;
  reveal: () => void;
  redo: () => void;
  /** Puts the line into the script. `isOwn` is false when the learner asked for it or it came out different. */
  goOn: (isOwn: boolean) => void;
}

const NOTHING = { lines: [], cards: new Map(), hidden: new Set<string>(), asked: new Set<string>() };

/** The same page machine as the session, without a store: a talk is not graded and not kept. */
export function useScene({
  scene,
  content,
  setup,
}: {
  scene: Scene;
  content: LanguageContent;
  setup: LearnerSetup;
}): SceneTalk {
  const [state, dispatch] = useReducer(sessionReducer, { ...NOTHING, queue: sceneEntries(scene) }, openSession);
  const [spoken, setSpoken] = useState<string[]>([]);
  const [ticks, setTicks] = useState<ReadonlyMap<string, boolean>>(new Map());
  const entry = currentEntry(state);
  const task = entry?.task.kind === 'exercise' ? entry.task : null;
  const sources = { content, setup };
  const { shown, isNudged } = state;

  return {
    state,
    task,
    said: saidGoals({ scene, spoken, ticks }),
    tick: (goalId, isTicked) => setTicks((old) => new Map([...old, [goalId, isTicked]])),
    check: (typed) => {
      if (task === null || shown !== null) return;
      const checked = checkAnswer(task, { typed, isNudged }, sources);
      if (checked.kind === 'nudge') return dispatch({ type: 'nudge', reason: checked.reason });
      const kinds = { correct: 'right', miss: 'miss', 'not-checked': 'not-checked' } as const;
      dispatch({
        type: 'verdict',
        shown: {
          kind: kinds[checked.verdict.kind],
          feedback: checked.feedback,
          isArticleUnchecked: checked.isArticleUnchecked,
          letters: checked.letters,
          errorTag: null,
          eventId: null,
        },
      });
    },
    hint: () => dispatch({ type: 'hint' }),
    reveal: () => {
      if (task !== null && shown === null)
        dispatch({
          type: 'verdict',
          shown: { ...REVEALED, feedback: revealAnswer(task, sources), eventId: null },
        });
    },
    redo: () => dispatch({ type: 'redo' }),
    goOn: (isOwn) => {
      if (entry === null || task === null || shown === null) return;
      const { given, right } = shown.feedback;
      // An unchecked line that the learner stands by is what they said, so it goes into the script as it is.
      const answer = shown.kind === 'not-checked' && isOwn ? given : right;
      const line = writtenLine({ id: entry.id, task, answer, status: isOwn ? 'right' : 'missed', setup });
      if (line !== null && isOwn) setSpoken((texts) => [...texts, spokenText(line)]);
      dispatch({ type: 'advance', line, comesBack: false });
    },
  };
}
