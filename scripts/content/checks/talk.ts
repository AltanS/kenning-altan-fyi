/**
 * The matters of a talk card. Code settles them from what the learner types, so each id it points at must
 * exist, and each phrase must be one the learner can come to from what the scene teaches.
 */
import type { Lang } from '#app/lib/lang';
import type { Scene, SceneTalk } from '#app/lib/tutor/types';
import { normalise } from '../engine';
import { rightSentences } from '../items';
import type { Say } from '../report';

/** What a learner may type, by the goals and the turns of the scene, as lists of words. */
function learnerLines({ goals, turns, lang }: Scene): string[][] {
  const lines = [...goals.map((goal) => goal.model), ...turns.flatMap((turn) => rightSentences(turn.task, lang))];
  return lines.map((line) => normalise(line, lang).split(' '));
}

/** "*" stands for one word or more, and the phrase may stand anywhere in the line. */
export function phraseOccurs(phrase: string, words: readonly string[], lang: Lang): boolean {
  const wanted = phrase.split(/\s+/u).flatMap((part) => (part === '*' ? [part] : normalise(part, lang).split(' '))).filter(Boolean);
  const from = (at: number, index: number): boolean => {
    const part = wanted[index];
    if (part === undefined) return true;
    if (part !== '*') return words[at] === part && from(at + 1, index + 1);
    for (let end = at + 1; end <= words.length; end += 1) {
      if (from(end, index + 1)) return true;
    }
    return false;
  };
  return words.some((_, start) => from(start, 0));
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
      if (lines.some((words) => phraseOccurs(phrase, words, scene.lang))) continue;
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
