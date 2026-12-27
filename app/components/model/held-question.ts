/**
 * The typed question of one place while the learner signs in at OpenRouter. The page is gone while they are there, and
 * waiting-question.ts carries one text over the way. This is how the text is written: with the place that it was asked
 * at, so that it never comes back under another word.
 */
import { z } from 'zod';

import type { AskAnchor } from './ask-run';
import { waitingQuestion } from './waiting-question';

const heldSchema = z.object({ place: z.string(), question: z.string() });

/** The thing that was asked about. What practice knows of a word can change on the way, so it is no part of it. */
function placeOf(anchor: AskAnchor): string | null {
  switch (anchor.kind) {
    case 'word':
      return JSON.stringify(['word', anchor.lang, anchor.lemma]);
    case 'sentence':
      return JSON.stringify(['sentence', anchor.lang, anchor.text]);
    case 'rule':
      return JSON.stringify(['rule', anchor.lang, anchor.unitId]);
    // There the question is a button, and it is still on the page.
    case 'miss':
    case 'week':
      return null;
  }
}

function read(): z.infer<typeof heldSchema> | null {
  const text = waitingQuestion.read();
  if (text === null) return null;
  try {
    return heldSchema.parse(JSON.parse(text));
  } catch {
    // Another version of the app wrote it before the sign-in. A card must not break for that.
    return null;
  }
}

/** null: nothing was typed, or the sheet is closed again. */
export function holdQuestion(anchor: AskAnchor, question: string | null): void {
  const place = placeOf(anchor);
  waitingQuestion.keep(place === null || question === null ? null : JSON.stringify({ place, question }));
}

export function isHeldFor(anchor: AskAnchor): boolean {
  const held = read();
  return held !== null && held.place === placeOf(anchor);
}

/** Gives the question to its place, one time. */
export function takeQuestion(anchor: AskAnchor): string | null {
  const held = read();
  if (held === null || held.place !== placeOf(anchor)) return null;
  waitingQuestion.take();
  return held.question;
}
