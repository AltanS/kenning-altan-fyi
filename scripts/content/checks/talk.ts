/**
 * The matters of a talk card. Code settles them from what the learner types, so each id it points at must
 * exist, and each phrase must be one the learner can come to from what the scene teaches.
 */
import { phraseOccurs } from '#app/lib/tutor/check/phrase';
import type { Scene, SceneTalk } from '#app/lib/tutor/types';
import { rightSentences } from '../items';
import type { Say } from '../report';

/** What a learner may type, by the goals and the turns of the scene, one line each. */
function learnerLines({ goals, turns, lang }: Scene): string[] {
  return [...goals.map((goal) => goal.model), ...turns.flatMap((turn) => rightSentences(turn.task, lang))];
}

function repeated(ids: readonly string[]): Set<string> {
  return new Set(ids.filter((id, index) => ids.indexOf(id) !== index));
}

function checkMatters(scene: Scene, talk: SceneTalk, say: Say): void {
  const matters = talk.matters ?? [];
  const matterIds = matters.map((matter) => matter.id);
  const answers = matters.flatMap((matter) => matter.answers);
  const answerIds = answers.map((answer) => answer.id);
  for (const id of repeated(matterIds)) say(id, 'matter id used twice in this scene');
  for (const id of repeated(answerIds)) say(id, 'answer id used twice in this scene');
  for (const matter of matters) {
    for (const before of matter.after ?? []) {
      if (!matterIds.includes(before)) say(matter.id, `after names "${before}", which is no matter of this scene`);
    }
  }
  const lines = learnerLines(scene);
  for (const answer of answers) {
    if (answer.price !== undefined && !talk.facts.includes(answer.price)) say(answer.id, `price "${answer.price}" is not one of facts, copy it from there`);
    for (const phrase of answer.phrases) {
      if (lines.some((text) => phraseOccurs({ phrase, text, lang: scene.lang }))) continue;
      say(answer.id, `phrase "${phrase}" matches no goal model and no accepted answer of a turn: change the phrase or add such a line`);
    }
  }
  for (const id of talk.totalOf ?? []) {
    if (!answerIds.includes(id)) say(id, 'totalOf names it, and it is no answer of this scene');
  }
}

export function checkTalk(scene: Scene, say: Say): void {
  const { talk } = scene;
  if (talk === undefined) return;
  if ((talk.total === undefined) !== (talk.totalOf === undefined)) say(scene.id, 'talk.total and talk.totalOf come together: add the one that is missing');
  checkMatters(scene, talk, say);
}
