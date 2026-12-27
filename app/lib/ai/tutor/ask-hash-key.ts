/** The names in ask-hashes.json. Apart from the file that reads it, because the script that writes it needs them too. */
import type { ModelClass, TutorMove } from '#app/lib/ai/tutor/ask-table';

/** With a family only where its row of MODEL_ROWS has fields of its own. */
export function askHashKey({ move, cls }: { move: TutorMove; cls: ModelClass }, family?: string): string {
  return [move, cls, ...(family === undefined ? [] : [family])].join(' ');
}
