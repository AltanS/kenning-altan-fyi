/** The parts of a scene that a talk needs, for both ways. */
import type { TalkLine } from '#app/lib/ai/contracts';
import { isMeant } from '#app/lib/ai/features/talk/meant';
import type { Scene } from '#app/lib/tutor/types';

export interface TalkScene extends Pick<Scene, 'id' | 'lang' | 'goals' | 'talk'> {
  partner: Pick<Scene['partner'], 'address'>;
}

/** Ids of the goals whose phrase stands in a line of the learner. Code ticks them, the model has no say in it. */
export function goalsUsed({ goals, lang }: Pick<TalkScene, 'goals' | 'lang'>, lines: readonly TalkLine[]): ReadonlySet<string> {
  const said = lines.filter((line) => line.who === 'learner').map((line) => line.text);
  const used = goals.filter((goal) => goal.phrases.some((phrase) => said.some((text) => isMeant({ phrase, text, lang }))));
  return new Set(used.map((goal) => goal.id));
}
