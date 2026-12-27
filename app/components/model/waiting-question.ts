/**
 * What the learner had typed when they left for OpenRouter. The page is gone while they are there, so the text travels
 * with the sign-in and waits here when they are back.
 *
 * A SCREEN WITH A QUESTION FIELD calls `keep` whenever the text changes while the sheet of the first model is open, and
 * `take` once when it is drawn. It writes the text in its own way, and nobody else reads it.
 */
let kept: string | null = null;

export const waitingQuestion = {
  keep(text: string | null): void {
    kept = text;
  },
  read: (): string | null => kept,
  /** Gives the text one time. */
  take(): string | null {
    const text = kept;
    kept = null;
    return text;
  },
};
