/** "--runs a b --out c": a flag takes every value up to the next flag. */
export function parseFlags(argv: readonly string[], known: readonly string[]): Map<string, string[]> {
  const flags = new Map<string, string[]>();
  let current: string[] | null = null;
  for (const word of argv) {
    if (!word.startsWith('--')) {
      if (current === null) throw new Error(`"${word}" belongs to no flag.`);
      current.push(word);
      continue;
    }
    const name = word.slice(2);
    if (!known.includes(name)) throw new Error(`Unknown flag --${name}. Known: ${known.join(', ')}.`);
    current = flags.get(name) ?? [];
    flags.set(name, current);
  }
  return flags;
}

export function one(flags: Map<string, string[]>, name: string): string | undefined {
  const values = flags.get(name);
  if (values === undefined) return undefined;
  if (values.length !== 1) throw new Error(`--${name} takes exactly one value.`);
  return values[0];
}

export function must(flags: Map<string, string[]>, name: string): string {
  const value = one(flags, name);
  if (value === undefined) throw new Error(`--${name} is needed.`);
  return value;
}
