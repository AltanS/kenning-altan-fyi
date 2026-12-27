/** The short text before the exercises of the week. Code has chosen the topics. */
import { isShort, LANGUAGE_NAMES, type AskInput, type Prompt } from './move';
import { tutorPrompt } from './tutor-voice';

export function weekLesson(input: AskInput): Prompt {
  const target = LANGUAGE_NAMES[input.lang];
  return tutorPrompt({
    ...input,
    standing: 'What ties my mistakes of this week together, and what should I watch for?',
    task: [
      'The facts list what the learner missed this week. The exercises follow your text, so do not write exercises.',
      'Say what these topics have in common only if they really have something in common. Else take them one by one.',
      'For each topic give one thing to watch for.',
      ...(isShort(input.style) ? ['Use only ' + target + ' words that stand in the facts.'] : []),
    ],
  });
}
