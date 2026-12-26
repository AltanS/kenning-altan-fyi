/** The written talk: the partner's lines are fixed, the learner's lines are exercises. It writes no review event. */
import { isMeant } from '#app/lib/ai/features/talk/meant';
import { plain } from '#app/lib/lang';
import type { Scene, SceneGoal } from '#app/lib/tutor/types';
import type { Entry } from '../session/task';
import type { WrittenLine } from '../session/written-line';

export function sceneEntries(scene: Scene): Entry[] {
  return scene.turns.map((turn) => ({
    id: turn.id,
    task: { kind: 'exercise', item: turn.task, recordKey: `talk:${scene.id}`, unit: null, word: null },
    step: null,
    reason: null,
    isRepeat: false,
  }));
}

export const spokenText = (line: Pick<WrittenLine, 'parts'>): string =>
  line.parts.map((part) => plain(part.text)).join('');

export interface SaidInput {
  scene: Scene;
  /** The lines the learner found alone. */
  spoken: readonly string[];
  /** What the learner ticked by hand, by goal. */
  ticks: ReadonlyMap<string, boolean>;
}

/**
 * The goals that are ticked: by hand, or because a line says their phrase and does not refuse it. A goal that stays
 * open is not a mistake.
 */
export function saidGoals({ scene, spoken, ticks }: SaidInput): SceneGoal[] {
  const isHeard = (goal: SceneGoal): boolean =>
    goal.phrases.some((phrase) => spoken.some((text) => isMeant({ phrase, text, lang: scene.lang })));
  return scene.goals.filter((goal) => ticks.get(goal.id) ?? isHeard(goal));
}
