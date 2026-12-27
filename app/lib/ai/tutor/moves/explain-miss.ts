/** "Explain it another way". Code has given the verdict, and the model may not speak against it. */
import { LANGUAGE_NAMES, tagged, type AskInput, type Prompt } from './move';
import { tutorPrompt } from './tutor-voice';
import { STANDING_QUESTIONS } from './standing';

export interface MissInput extends AskInput {
  /** What the learner typed. It comes from the screen of that moment and is never stored. */
  typed: string;
}

export function explainMiss(input: MissInput): Prompt {
  const prompt = tutorPrompt({
    ...input,
    standing: STANDING_QUESTIONS.miss,
    task: [
      'The learner answered a ' + LANGUAGE_NAMES[input.lang] + ' exercise, and the app marked the answer as wrong. That is settled.',
      'Never say that the answer of the learner is right, correct, also possible or acceptable.',
      'Explain why the right answer is needed here, in other words than the rule in the facts. Use one new example.',
      'If the facts do not say enough to know why the answer is wrong, compare the two forms and say no more.',
    ],
  });
  return { system: prompt.system, messages: [...prompt.messages.slice(0, -1), withTyped(prompt, input.typed)] };
}

function withTyped(prompt: Prompt, typed: string): Prompt['messages'][number] {
  const last = prompt.messages.at(-1)?.content ?? '';
  return { role: 'user', content: tagged('answer_of_learner', [typed]) + '\n' + last };
}
