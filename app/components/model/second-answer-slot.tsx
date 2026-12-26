import type { Lang } from '#app/lib/lang';

export interface SecondAnswerSlotProps {
  text: string;
  from: Lang;
  to: Lang;
  /** The text of the first answer, which stays on the screen in every case. */
  first: string;
}

/** The labelled second translation under the first answer. Renders nothing until the AI hand fills it. */
export function SecondAnswerSlot(_props: SecondAnswerSlotProps): null {
  return null;
}
