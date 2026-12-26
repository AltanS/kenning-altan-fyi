/**
 * Which files a file loads, read from the source. No module is evaluated.
 *
 * It follows static and dynamic imports and workers, through relative paths, `#app/`
 * and `#drizzle/`. An `import type` and an `export type` load nothing. The name of
 * a package is kept as it is written, so a test can ask for one.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

const ALIASES = { '#app/': 'app/', '#drizzle/': 'drizzle/' } as const;

function withoutCommentsAndTypes(source: string): string {
  return source
    .replaceAll(/\/\*[\s\S]*?\*\//g, '')
    .replaceAll(/^\s*\/\/.*$/gm, '')
    .replaceAll(/^(?:import|export) type [\s\S]*?from '[^']+';/gm, '');
}

/** A name from an import as a path in the repository without its ending, or `null` for a package. */
function pathOf(name: string, importer: string): string | null {
  if (name.startsWith('.')) return relative(ROOT, join(ROOT, dirname(importer), name));
  const alias = Object.entries(ALIASES).find(([prefix]) => name.startsWith(prefix));
  return alias === undefined ? null : alias[1] + name.slice(alias[0].length);
}

function loadedBy(file: string): string[] {
  if (!/\.tsx?$/.test(file) || !existsSync(join(ROOT, file))) return [];
  const code = withoutCommentsAndTypes(readFileSync(join(ROOT, file), 'utf8'));
  const names = [...code.matchAll(/(?:from |import |import\(|new URL\()'([^']+)'/g)].map((match) => match[1] ?? '');
  return names.map((name) => {
    const path = pathOf(name, file);
    if (path === null) return name;
    const candidates = [path, `${path}.ts`, `${path}.tsx`, join(path, 'index.ts')];
    return candidates.find((candidate) => /\.\w+$/.test(candidate) && existsSync(join(ROOT, candidate))) ?? path;
  });
}

/**
 * Everything one file loads, itself included, each with the file that loaded it first.
 * A walk does not go through a file of `cut`, so it finds what is reached another way.
 */
export function modulesFrom(start: string, cut: readonly string[] = []): Map<string, string | null> {
  const found = new Map<string, string | null>([[start, null]]);
  for (const file of found.keys()) {
    if (cut.includes(file)) continue;
    for (const next of loadedBy(file)) if (!found.has(next)) found.set(next, file);
  }
  return found;
}

/** The chain of imports from the start of the walk to one module, for a message a person can act on. */
export function chainTo(module: string, found: ReadonlyMap<string, string | null>): string {
  const chain = [module];
  for (let by = found.get(module) ?? null; by !== null; by = found.get(by) ?? null) chain.unshift(by);
  return chain.join(' > ');
}
