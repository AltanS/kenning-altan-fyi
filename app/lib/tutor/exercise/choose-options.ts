import type { Lang } from '#app/lib/lang';
import { expand } from '#app/lib/tutor/check/expand';
import { seededFrom, shuffled } from '#app/lib/tutor/plan/random';
import type { ChooseItem } from '#app/lib/tutor/types';

/** The key and every named wrong answer, in an order that the session seed fixes. */
export function chooseOptions({ item, lang, seed }: { item: ChooseItem; lang: Lang; seed: string }): string[] {
  const patterns = [item.accepted[0], ...item.wrong.map((wrong) => wrong.answer)];
  const options = patterns.map((pattern) => expand(pattern, lang)[0] ?? pattern);
  return shuffled(options, seededFrom(`${seed}:${item.id}`));
}
