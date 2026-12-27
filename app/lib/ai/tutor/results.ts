/**
 * What our tests say about a model, a move and a language: one line of information under the model. It opens and
 * closes nothing. results.json is written by scripts/ai-gates and scripts/tutor-bench, never by hand.
 */
import { infoLine, type InfoLine, type ModelClass, type TestResult, type TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { Lang } from '#app/lib/lang';
import { askHashOf } from './ask-hash';
import { resultsSchema } from './results-schema';
import resultsFile from './results.json';

const RESULTS: readonly TestResult[] = resultsSchema.parse(resultsFile);

export interface InfoAsked {
  family: string;
  cls: ModelClass;
  move: TutorMove;
  lang: Lang;
}

/**
 * A family has one line, whatever model of it ran and whatever the other language was, so its runs are added up. A
 * person has read a family only when a person has read each of the runs.
 */
function pooled(results: readonly TestResult[]): TestResult[] {
  const [first, ...rest] = results;
  if (first === undefined) return [];
  const sum = (count: 'samples' | 'wrong' | 'misfit'): number => results.reduce((total, result) => total + result[count], 0);
  const isReadByPerson = rest.every(({ readBy }) => readBy !== '');
  return [{ ...first, samples: sum('samples'), wrong: sum('wrong'), misfit: sum('misfit'), readBy: isReadByPerson ? first.readBy : '' }];
}

export function infoIn(results: readonly TestResult[], { family, cls, move, lang }: InfoAsked): InfoLine {
  const askHash = askHashOf({ family, cls, move });
  const runs = results.filter((result) => result.family === family && result.move === move && result.lang === lang && result.askHash === askHash);
  return infoLine({ results: pooled(runs), family, move, lang, askHash });
}

export function infoOf(asked: InfoAsked): InfoLine {
  return infoIn(RESULTS, asked);
}
