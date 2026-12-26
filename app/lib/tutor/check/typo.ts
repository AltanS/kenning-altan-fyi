const MIN_LETTERS = 5;

/** One letter added, lost, changed or swapped, before the last two letters, which carry the grammar. */
export function isOneTypo({ typed, key }: { typed: string; key: string }): boolean {
  if (key.length < MIN_LETTERS || Math.abs(typed.length - key.length) > 1 || typed === key) return false;
  if (typed.slice(-2) !== key.slice(-2)) return false;
  let start = 0;
  while (start < Math.min(typed.length, key.length) && typed[start] === key[start]) start += 1;
  const isSwap = typed[start] === key[start + 1] && typed[start + 1] === key[start] && typed.slice(start + 2) === key.slice(start + 2);
  return (
    isSwap ||
    typed.slice(start + 1) === key.slice(start + 1) ||
    typed.slice(start) === key.slice(start + 1) ||
    typed.slice(start + 1) === key.slice(start)
  );
}
