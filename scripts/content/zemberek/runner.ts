/**
 * Zemberek as a subprocess. The jar is not part of the app and not in the repository:
 * scripts/content/zemberek/fetch.sh puts it under .data/, and its hash is checked here before each run.
 * Java comes from PATH, for example "nix shell nixpkgs#jdk21_headless".
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const ZEMBEREK_VERSION = '0.22.0';
export const ZEMBEREK_SHA256 = '66583a57ffc0bd28e0da8bbd14ebb5eba24fd6e9a5b0c7b5e35e5b887fb902b4';

const SOURCE = resolve(import.meta.dirname, 'Zemberek.java');
const DEFAULT_JAR = resolve(import.meta.dirname, '../../../.data/zemberek/zemberek-full.jar');

export interface Analysis {
  lemma: string;
  pos: string;
  /** Morpheme ids joined by ",", for example "Noun,A3sg,Dat". */
  morphemes: string;
}

export interface Morphology {
  /** One entry per word, empty when Zemberek cannot read the word. */
  analyse(words: readonly string[]): Map<string, Analysis[]>;
  /** Surfaces Zemberek builds for a lemma and morphemes, in lower case. */
  generate(requests: readonly { lemma: string; morphemes: string }[]): string[][];
}

export class ToolMissing extends Error {}

export function jarPath(): string {
  return process.env.ZEMBEREK_JAR ?? DEFAULT_JAR;
}

function run(lines: readonly string[]): string[] {
  if (lines.length === 0) return [];
  const jar = jarPath();
  if (!existsSync(jar)) throw new ToolMissing(`no Zemberek jar at ${jar}, run scripts/content/zemberek/fetch.sh`);
  const hash = createHash('sha256').update(readFileSync(jar)).digest('hex');
  if (hash !== ZEMBEREK_SHA256) throw new ToolMissing(`${jar} is not the pinned Zemberek ${ZEMBEREK_VERSION} (sha256 ${hash})`);
  const result = spawnSync('java', ['-cp', jar, SOURCE], { input: `${lines.join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (result.error !== undefined) throw new ToolMissing(`java did not start: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`Zemberek failed: ${result.stderr}`);
  // The library logs to stdout with a "I|time|" prefix, between our answer lines.
  const answers = result.stdout.split('\n').filter((line) => !/^[TDIWE]\|\d/u.test(line)).slice(0, lines.length);
  if (answers.length !== lines.length) throw new Error(`Zemberek answered ${answers.length} of ${lines.length} requests`);
  return answers;
}

export const zemberek: Morphology = {
  analyse(words) {
    const unique = [...new Set(words)];
    const answers = run(unique.map((word) => `A\t${word}`));
    return new Map(unique.map((word, index) => [word, parseAnalyses(answers[index] ?? '')]));
  },
  generate(requests) {
    return run(requests.map((request) => `G\t${request.lemma}\t${request.morphemes}`)).map((line) =>
      line === '' ? [] : line.split('|').map((surface) => surface.toLocaleLowerCase('tr')),
    );
  },
};

function parseAnalyses(line: string): Analysis[] {
  if (line === '') return [];
  return line.split('|').map((part) => {
    const [lemma = '', pos = '', morphemes = ''] = part.split(';');
    return { lemma, pos, morphemes };
  });
}
