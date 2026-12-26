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

/**
 * The typos that hardly ever make another form of a word: two letters swapped, or a double letter typed
 * once, a letter typed twice, or "ie" typed as "i". "schauten" and "sahen" are not among them, so a sentence with them is
 * not called right. The learner judges it.
 */
export function isFingerSlip({ typed, key }: { typed: string; key: string }): boolean {
  if (!isOneTypo({ typed, key })) return false;
  if (typed.length === key.length) return [...typed].toSorted().join('') === [...key].toSorted().join('');
  const [long, short] = typed.length > key.length ? [typed, key] : [key, typed];
  return [...long].some((letter, index) => {
    const before = long[index - 1];
    const isQuiet = letter === before || (letter === 'e' && before === 'i');
    return isQuiet && long.slice(0, index) + long.slice(index + 1) === short;
  });
}
