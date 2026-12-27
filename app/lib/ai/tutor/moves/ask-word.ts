/** "Ask about this word": the learner's own question, or what is worth knowing about it. */
import type { AskInput, Prompt } from './move';
import { tutorPrompt } from './tutor-voice';

export function askWord(input: AskInput): Prompt {
  return tutorPrompt({
    ...input,
    standing: 'What should I know about this word?',
    task: [
      'The question is about the word in the facts.',
      'Only if learners really confuse this word with another one, say the difference. Else do not bring up other words.',
    ],
  });
}
