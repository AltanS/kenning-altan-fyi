/**
 * The prompt of a scene in the plain way: the model gets the whole card and leads the talk. The text is word for word
 * the one of the bench (scripts/tutor-bench), and only the level changes in it, so the numbers of the bench stand for
 * the app.
 */
import { LANGUAGE_NAMES, tagged } from '#app/lib/ai/tutor/moves/move';
import type { TutorLevel } from '#app/lib/ai/tutor/contracts';
import type { Lang } from '#app/lib/lang';
import type { Address, SceneTalk } from '#app/lib/tutor/types';

export const ADDRESS = {
  Sie: 'Say "Sie" to the person.',
  du: 'Say "du" to the person.',
  usted: 'Say "usted" to the person.',
  tú: 'Say "tú" to the person.',
  siz: 'Say "siz" to the person.',
  sen: 'Say "sen" to the person.',
  you: '',
} satisfies Record<Address, string>;

const list = (items: readonly string[]): string => items.map((item) => `- ${item}`).join('\n');

const allFacts = ({ facts, knows = [], total }: SceneTalk): string[] => [...facts, ...knows, ...(total === undefined ? [] : [total])];

/** Goes with the facts that stand again behind every line. */
const OWN_WORDS_RULE = '\n- If the card does not say it, say so in your own words. Do not guess.';

/** The facts of the card a second time, behind the line of the learner: a model loses them in a long talk. */
export function factsNote(talk: SceneTalk): string {
  return `What you know, and nothing else: ${allFacts(talk).join(' ')} If the card does not say it, say so in your own words.`;
}

export interface SceneSystem {
  lang: Lang;
  level: TutorLevel;
  address: Address;
  talk: SceneTalk;
  factsAgain: boolean;
}

export function sceneSystem({ lang, level, address, talk, factsAgain }: SceneSystem): string {
  const language = LANGUAGE_NAMES[lang];
  return `You are playing a role in a spoken conversation with a person who is learning ${language} at level ${level}.
Your role (written in ${language}): ${talk.role}.
Speak only ${language}. ${ADDRESS[address]}

What you know. These are the only facts:
${list(allFacts(talk))}

Things you may ask or offer when it fits, not as a script:
${list(talk.lines)}

How to talk:
- Talk like a real person in this role who is also a good language teacher: warm, natural, leading the talk.
- React to what the person really said, also when it is about something else. Then you may gently lead back.
- One or two short sentences, with easy everyday words at level ${level}.
- You may ask at most one question. Never ask again what the person has already answered or refused.
- Never invent a price, a time, a place, a thing or an offer. If it is not in what you know, say that you do not know or do not have it.
- Never correct the person and never talk about their ${language}.
- If the person says goodbye, say goodbye and ask nothing.${factsAgain ? OWN_WORDS_RULE : ''}

Answer with the words you say, and nothing else: no notes, no translation, no quotation marks, no lists, no emoji.`;
}

/** Behind the last line of the learner when the talk is at its last turn. */
export const LAST_TURN_NOTE = 'This is the last turn. Answer, then say goodbye. Ask nothing.';
