/** "Ask about this rule". */
import type { AskInput, Prompt } from './move';
import { tutorPrompt } from './tutor-voice';
import { STANDING_QUESTIONS } from './standing';

export function askRule(input: AskInput): Prompt {
  return tutorPrompt({
    ...input,
    standing: STANDING_QUESTIONS.rule,
    task: [
      'The question is about the rule in the facts.',
      'If the rule of the card is a simplification and the question touches an exception, name the exception honestly.',
    ],
  });
}
