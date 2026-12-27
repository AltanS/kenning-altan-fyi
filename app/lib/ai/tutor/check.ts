/**
 * The guards of a move, as the tutor calls them. The guards themselves belong to the hand that owns the talk.
 * It is synchronous, because it runs between two pieces of a stream, before a sentence reaches the screen.
 */
import type { GuardName, TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { ExplainLang, Lang } from '#app/lib/lang';

export interface CheckInput {
  move: TutorMove;
  /** The guards of the row of the table. */
  guards: readonly GuardName[];
  /** All the model has written that would be shown, the newest sentence included. */
  text: string;
  sentence: string;
  lang: Lang;
  explainIn: ExplainLang;
  /** What the model was told, so a number or a form that stands there is no new one. */
  facts: readonly string[];
}

/** null: nothing against showing it. */
export type CheckText = (input: CheckInput) => GuardName | null;
