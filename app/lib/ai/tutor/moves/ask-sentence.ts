/** "Ask about this sentence". */
import type { AskInput, Prompt } from './move';
import { tutorPrompt } from './tutor-voice';

export function askSentence(input: AskInput): Prompt {
  return tutorPrompt({
    ...input,
    standing: 'What should I know about this sentence?',
    task: [
      'The question is about the sentence in the facts.',
      'Explain with the words of that sentence. Quote the part you talk about exactly as it stands there.',
      'The translation in the facts can be free or wrong. If it says something else than the sentence, say so.',
    ],
  });
}
