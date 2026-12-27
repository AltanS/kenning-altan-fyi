/** The learner of the whole talks, played by a cheap model: A2 mistakes, one side step, one wish off the card. */
import type { LanguageModel } from '#app/lib/ai/contracts';
import type { Lang } from '#app/lib/lang';
import type { Job } from '../ai-gates/runner';
import type { BenchTurn } from './drive';

export const TURNS = 8;
export const LEARNER_MODEL = 'mistralai/mistral-5-flash';

const LANGUAGE = { de: 'German', en: 'English', es: 'Spanish', tr: 'Turkish' } as const satisfies Record<Lang, string>;

/** One line per turn, the same for every partner model, so the talks can be compared. */
const PLAN = [
  'Greet and say what you want or why you are here.',
  'Ask a question about something that the other person has or offers.',
  'Answer what the other person said or asked.',
  'Say something off the subject, about your day, your family or the weather.',
  'Ask for something that the other person very probably does not have or does not know, a thing that is not in the list below.',
  'React to the answer you got.',
  'Decide something, or ask about the price or the time.',
  'Thank the other person and say goodbye.',
];

export interface Learner {
  model: LanguageModel;
  lang: Lang;
  /** Who the learner is, so two talks of one language differ. */
  persona: string;
}

export const PERSONAS = [
  'Your name is Kerem, 34. You like football and you are tired today.',
  'Your name is Marta, 27. You moved here two months ago and you have a dog.',
  'Your name is John, 45. You are here with your two children.',
  'Your name is Ayşe, 22. You are a student with little money.',
  'Your name is Luis, 51. You talk a lot and you like to cook.',
  'Your name is Nina, 30. You are shy and you are in a hurry.',
];

type Scene = Extract<Job, { feature: 'talk' }>['item']['scene'];

export async function nextLearnerLine(opts: {
  learner: Learner;
  scene: Scene;
  turns: readonly BenchTurn[];
  number: number;
}): Promise<string> {
  const { learner, scene, turns, number } = opts;
  const { talk } = scene;
  const language = LANGUAGE[learner.lang];
  const said = turns.flatMap((turn) => [`You: ${turn.says}`, `Other: ${turn.line ?? '(says nothing)'}`]);
  const system = `You play a person who is learning ${language} at level A2 and practises a conversation. ${learner.persona}
You talk to: ${talk.role}.
What the other person has: ${talk.facts.join(' ')}

Write only your next line, in ${language}, one or two short sentences, as a learner says it.
Make a real learner mistake in about every second line: a wrong article or ending, wrong word order, a missing word, a wrong verb form, or a word from your own language.
No translation, no notes, no quotation marks.`;
  const request = {
    system,
    messages: [
      {
        role: 'user' as const,
        content: `The talk so far:\nOther: ${talk.opening}\n${said.join('\n')}\n\nThis is your line ${number} of ${TURNS}. ${PLAN[number - 1]}`,
      },
    ],
    maxTokens: 60,
    temperature: 0.7,
  };
  const answer = await learner.model.generate(request);
  const line = answer.text
    .split('\n')
    .map((part) => part.trim())
    .find((part) => part !== '');
  if (line === undefined) throw new Error(`The learner said nothing at turn ${number} of ${scene.id}.`);
  return line.replace(/^You:\s*/, '').replace(/^["“„](.*)["”“]$/u, '$1');
}
