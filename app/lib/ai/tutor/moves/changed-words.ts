/** Which words of a line another line has in their place. Code reads it from the two texts, never from the model. */
import type { Suggestion } from '#app/lib/ai/tutor/contracts';
import type { Lang } from '#app/lib/lang';
import { normalise } from '#app/lib/tutor/check/normalise';

interface Word {
  /** As it stands there, without the marks around it: they belong to the sentence. */
  text: string;
  /** Equal for two words that differ only in what is free. */
  key: string;
}

function wordsIn(text: string, lang: Lang): Word[] {
  return text
    .split(/\s+/u)
    .map((word) => word.replaceAll(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((word) => word !== '')
    .map((word) => ({ text: word, key: normalise(word, lang) }));
}

/** How many words the two lines have in common from two places on. */
function commonFrom(a: readonly Word[], b: readonly Word[]): (i: number, j: number) => number {
  const table = Array.from({ length: a.length + 1 }, () => Array.from({ length: b.length + 1 }, () => 0));
  const at = (i: number, j: number): number => table[i]?.[j] ?? 0;
  for (let i = a.length - 1; i >= 0; i -= 1) {
    const row = table[i] ?? [];
    for (let j = b.length - 1; j >= 0; j -= 1) row[j] = a[i]?.key === b[j]?.key ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
  }
  return at;
}

/** Changed words side by side are one pair. An empty `from` is a word that came in, an empty `to` one that went. */
export function changedWords({ said, better, lang }: { said: string; better: string; lang: Lang }): Suggestion['changed'] {
  const from = wordsIn(said, lang);
  const to = wordsIn(better, lang);
  const common = commonFrom(from, to);
  const runs: { from: string[]; to: string[] }[] = [{ from: [], to: [] }];
  let i = 0;
  let j = 0;
  while (i < from.length || j < to.length) {
    const [old, fresh, run] = [from[i], to[j], runs.at(-1)];
    if (old !== undefined && old.key === fresh?.key) {
      runs.push({ from: [], to: [] });
      i += 1;
      j += 1;
      continue;
    }
    if (old !== undefined && (fresh === undefined || common(i + 1, j) >= common(i, j + 1))) {
      run?.from.push(old.text);
      i += 1;
      continue;
    }
    if (fresh !== undefined) run?.to.push(fresh.text);
    j += 1;
  }
  return runs.filter((run) => run.from.length + run.to.length > 0).map((run) => ({ from: run.from.join(' '), to: run.to.join(' ') }));
}
