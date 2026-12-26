import type { Lang } from '#app/lib/lang';
import { normalise } from '#app/lib/tutor/check/normalise';
import type { DiffToken } from '#app/lib/tutor/types';

/** Length of the longest common run of words from each pair of positions to the end. */
function commonLengths(a: readonly string[], b: readonly string[]): (i: number, j: number) => number {
  const table = Array.from({ length: a.length + 1 }, () => Array.from({ length: b.length + 1 }, () => 0));
  const at = (i: number, j: number): number => table[i]?.[j] ?? 0;
  for (let i = a.length - 1; i >= 0; i -= 1) {
    const row = table[i] ?? [];
    for (let j = b.length - 1; j >= 0; j -= 1) row[j] = a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
  }
  return at;
}

/** The right answer word by word, marked where the learner's answer differs. The learner's text is never marked. */
export function diffAnswer({ typed, right, lang }: { typed: string; right: string; lang: Lang }): DiffToken[] {
  const given = normalise(typed, lang).split(' ');
  const words = right.split(' ');
  // One written word can hold two parts: "doesn't" is compared as "does" and "not".
  const wanted = words.flatMap((word, index) => normalise(word, lang).split(' ').map((part) => ({ part, index })));
  const common = commonLengths(given, wanted.map((entry) => entry.part));
  const changed = new Set<number>();
  let i = 0;
  wanted.forEach(({ part, index }, j) => {
    while (i < given.length && given[i] !== part && common(i + 1, j) >= common(i, j + 1) && common(i + 1, j) > 0) i += 1;
    if (given[i] !== part) {
      changed.add(index);
      return;
    }
    i += 1;
  });
  return words.map((text, index) => ({ text, isChanged: changed.has(index) }));
}
