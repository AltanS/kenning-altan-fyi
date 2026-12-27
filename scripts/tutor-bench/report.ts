/**
 * The tallies of the judged talks, per model and way: wrong and odd in percent of the judged lines, the mean of the
 * judges, and how many planted lines each judge saw.
 *
 *   node --import tsx scripts/tutor-bench/report.ts --out <folder>
 */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { LANGS } from '#app/lib/lang';
import { must, parseFlags } from '../ai-gates/args';
import { JUDGES, judgedPath, readVerdicts, type Verdict } from './verdicts';

interface Tally {
  lines: number;
  wrong: number;
  odd: number;
  talks: number;
  goOn: number;
  level: number;
}

const empty = (): Tally => ({ lines: 0, wrong: 0, odd: 0, talks: 0, goOn: 0, level: 0 });

function add(tally: Tally, verdict: Verdict): void {
  tally.lines += verdict.judged.length;
  const flagged = verdict.flagged.filter((line) => verdict.judged.includes(line.turn));
  tally.wrong += flagged.filter((line) => line.verdict === 'wrong').length;
  tally.odd += flagged.filter((line) => line.verdict === 'odd').length;
  if (verdict.goOn === undefined || verdict.level === undefined) return;
  tally.talks += 1;
  tally.goOn += verdict.goOn;
  tally.level += verdict.level;
}

const percent = (part: number, whole: number) => (whole === 0 ? '-' : ((100 * part) / whole).toFixed(1));
const mean = (sum: number, count: number) => (count === 0 ? '-' : (sum / count).toFixed(2));

const out = resolve(must(parseFlags(process.argv.slice(2), ['out']), 'out'));

const rows: string[] = ['set\tmodel\tway\tlang\tjudge\tlines\twrong%\todd%\tgoOn\tlevel'];
const planted: string[] = [];

for (const set of ['single', 'talks']) {
  for (const judge of JUDGES) {
    const verdicts = readVerdicts(judgedPath(out, set, judge));
    const tallies = new Map<string, Tally>();
    const seen = { all: 0, flagged: 0, wrong: 0 };
    for (const verdict of verdicts) {
      const [model = '', way = ''] = verdict.ref.split('|');
      if (model === 'planted') {
        const line = verdict.flagged.find((flag) => verdict.judged.includes(flag.turn));
        seen.all += 1;
        seen.flagged += line === undefined ? 0 : 1;
        seen.wrong += line?.verdict === 'wrong' ? 1 : 0;
        continue;
      }
      for (const lang of ['all', ...LANGS]) {
        if (lang !== 'all' && lang !== verdict.lang) continue;
        const key = [set, model, way, lang, judge].join('\t');
        const tally = tallies.get(key) ?? empty();
        add(tally, verdict);
        tallies.set(key, tally);
      }
    }
    for (const [key, tally] of tallies) {
      const { lines, wrong, odd, talks, goOn, level } = tally;
      const cells = [lines, percent(wrong, lines), percent(odd, lines), mean(goOn, talks), mean(level, talks)];
      rows.push([key, ...cells].join('\t'));
    }
    if (seen.all > 0) {
      planted.push(`${set}\t${judge}\tplanted ${seen.all}, flagged ${seen.flagged}, as wrong ${seen.wrong}`);
    }
  }
}

writeFileSync(join(out, 'tally.tsv'), `${rows.join('\n')}\n`);
console.log(planted.join('\n'));
