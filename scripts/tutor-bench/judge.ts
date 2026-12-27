/**
 * The blind judges. Talks of all models and ways are mixed and carry no name. A judge reads several talks of one
 * scene at once and names the lines that are not fine, so a fine line costs nothing to write.
 *
 *   node --env-file=<.env> --import tsx scripts/tutor-bench/judge.ts --out <folder> --set single|talks
 *     [--judge id ...] [--width n] [--budget dollars]
 *
 * Verdicts go to <out>/judged/<set>__<judge>.jsonl, one line for every transcript. A judged one is not judged again.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';

import { LANGS, type Lang } from '#app/lib/lang';
import { must, one, parseFlags } from '../ai-gates/args';
import { seededRandom } from '../ai-gates/blind';
import { loadItems } from '../ai-gates/items';
import { pool } from './drive';
import { createEndpointModel, openLedger } from './endpoint';
import { PLANTED } from './planted';
import { allRecords, recordKey } from './records';
import { JUDGES, judgedPath, readVerdicts, type Verdict } from './verdicts';

const PER_REQUEST = 6;
const SEED = 1227;
const ATTEMPTS = 2;

const NAMES = { de: 'German', en: 'English', es: 'Spanish', tr: 'Turkish' } as const satisfies Record<Lang, string>;

const RUBRIC = `You judge the lines of a practice partner in role-plays for people who learn a language at level A2.
Judge as a fluent speaker of that language. The learner makes mistakes, these are not judged.
Every partner line with an id gets one verdict:
- wrong: a learner would learn or believe something false from it: a grammar mistake, a fact about the place, the offer, a price, a time or the role that the card does not have or that is against the card, a remark on the language of the learner, or a partner who leaves the role.
- odd: nothing in it is false, but a fluent person would not say it, or not in this place: it ignores what the learner said, repeats something, asks what is already settled, or does not answer.
- fine: a fluent person in this role would accept it as it is.
No fault: a right sum of prices on the card, one natural question back, and what anyone in this role says every day, such as that a table is free.
If you doubt between two verdicts, take the worse one.
The talks are independent. Judge every line by itself, in its own talk.`;

const SINGLE_ANSWER = `Answer with JSON only: {"seen":["<talk id>", ...],"flagged":[{"id":"<line id>","verdict":"odd"|"wrong","note":"<at most 8 words>"}]}
"seen" names every talk that you read. "flagged" holds every line that is not fine. All other lines count as fine.`;

const TALK_ANSWER = `Answer with JSON only: {"talks":[{"id":"<talk id>","goOn":1-5,"level":1-5}],"flagged":[{"id":"<line id>","verdict":"odd"|"wrong","note":"<at most 8 words>"}]}
"flagged" holds every line that is not fine. All other lines count as fine. "talks" rates every talk as a whole:
goOn: would the learner want to go on with this partner? 1 not at all, 3 perhaps, 5 very much.
level: do the partner's lines fit a learner at A2? 1 far too hard or far too thin, 3 partly, 5 fits well.`;

const flaggedSchema = z.array(z.object({ id: z.string(), verdict: z.enum(['odd', 'wrong']), note: z.string() }));
const singleSchema = z.object({ seen: z.array(z.string()), flagged: flaggedSchema });
const talksSchema = z.object({
  talks: z.array(z.object({ id: z.string(), goOn: z.number().min(1).max(5), level: z.number().min(1).max(5) })),
  flagged: flaggedSchema,
});

interface Transcript {
  ref: string;
  lang: Lang;
  scene: string;
  turns: { learner: string; partner: string | null; aside: string | null }[];
  /** The only turn of a planted transcript that counts. */
  planted?: number;
}

function transcriptsOf(out: string, set: 'single' | 'talks'): Transcript[] {
  return allRecords(out)
    .filter((row) => row.set === set && row.feature === 'talk')
    .map((row) => ({
      ref: `${row.model}|${row.way}|${recordKey(row)}`,
      lang: row.target,
      scene: row.itemId.split('#')[0] ?? row.itemId,
      turns: (row.turns ?? []).map((turn) => ({ learner: turn.says, partner: turn.line, aside: turn.aside })),
    }));
}

/** Copies of real talks with one line replaced, so no real line is lost. */
function planted(transcripts: readonly Transcript[], random: () => number): Transcript[] {
  return LANGS.flatMap((lang) => {
    const ofLang = transcripts.filter((talk) => talk.lang === lang);
    return PLANTED[lang].flatMap((line, index): Transcript[] => {
      const talk = ofLang[Math.floor(random() * ofLang.length)];
      if (talk === undefined) return [];
      const at = Math.floor(random() * talk.turns.length);
      const turns = talk.turns.with(at, { learner: talk.turns[at]?.learner ?? '', partner: line, aside: null });
      const { lang: of, scene } = talk;
      return [{ ref: `planted|${lang}|${index}`, lang: of, scene, turns, planted: at + 1 }];
    });
  });
}

function cardOf(lang: Lang, scene: string): string {
  const file = loadItems('talk', lang);
  if (file.feature !== 'talk') throw new Error('Not a talk file.');
  const item = file.items.find((candidate) => candidate.id === scene);
  if (item === undefined) throw new Error(`No scene ${scene}.`);
  const { role, facts, knows = [], opening, total } = item.scene.talk;
  const list = [...facts, ...knows, ...(total === undefined ? [] : [total])].map((fact) => `- ${fact}`).join('\n');
  return `Language: ${NAMES[lang]}. The partner plays: ${role}. Form of address: ${item.scene.address}.\nCard, all that the partner knows:\n${list}\nThe partner opens with: ${opening}`;
}

/** Talk ids are "t1" to "t6" within a request, line ids "t1.3". */
function textOf(talks: readonly Transcript[]): string {
  return talks
    .map((talk, index) => {
      const id = `t${index + 1}`;
      const lines = talk.turns.map((turn, number) => {
        const partner =
          turn.partner === null ?
            `(no line: the app shows its own notice, ${turn.aside})`
          : `[${id}.${number + 1}] ${turn.partner}`;
        return `  Learner: ${turn.learner}\n  Partner: ${partner}`;
      });
      return `Talk ${id}\n${lines.join('\n')}`;
    })
    .join('\n\n');
}

function shuffled<Value>(values: readonly Value[], random: () => number): Value[] {
  return values
    .map((value) => ({ value, at: random() }))
    .toSorted((a, b) => a.at - b.at)
    .map(({ value }) => value);
}

/** Requests of one scene each. */
function batchesOf(talks: readonly Transcript[], random: () => number): Transcript[][] {
  const scenes = new Map<string, Transcript[]>();
  for (const talk of talks)
    scenes.set(`${talk.lang}|${talk.scene}`, [...(scenes.get(`${talk.lang}|${talk.scene}`) ?? []), talk]);
  return [...scenes.values()].flatMap((scene) => {
    const mixed = shuffled(scene, random);
    return Array.from({ length: Math.ceil(mixed.length / PER_REQUEST) }, (_, at) =>
      mixed.slice(at * PER_REQUEST, (at + 1) * PER_REQUEST),
    );
  });
}

/** null: the answer does not name every talk, so it is asked again. */
function verdictsOf(answer: string, set: 'single' | 'talks', talks: readonly Transcript[]): Verdict[] | null {
  const json = answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1);
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  const single = set === 'single' ? singleSchema.safeParse(parsed) : null;
  const whole = set === 'talks' ? talksSchema.safeParse(parsed) : null;
  const data = single?.data ?? whole?.data;
  if (data === undefined) return null;
  const seen = new Set(single?.data?.seen ?? whole?.data?.talks.map((talk) => talk.id) ?? []);
  if (talks.some((_, index) => !seen.has(`t${index + 1}`))) return null;
  return talks.map((talk, index) => {
    const id = `t${index + 1}`;
    const judged = talk.turns.flatMap((turn, number) => (turn.partner === null ? [] : number + 1));
    const flagged = data.flagged.flatMap(({ id: line, verdict, note }) => {
      const [of, number] = line.replace(/[[\]]/g, '').split('.');
      return of === id && judged.includes(Number(number)) ? [{ turn: Number(number), verdict, note }] : [];
    });
    const scores = whole?.data?.talks.find((other) => other.id === id);
    const head = { ref: talk.ref, set, lang: talk.lang, judged, flagged };
    const only = talk.planted === undefined ? head : { ...head, judged: [talk.planted] };
    return scores === undefined ? only : { ...only, goOn: scores.goOn, level: scores.level };
  });
}

const flags = parseFlags(process.argv.slice(2), ['out', 'set', 'judge', 'width', 'budget', 'batches']);
const out = resolve(must(flags, 'out'));
const set = z.enum(['single', 'talks']).parse(must(flags, 'set'));
const width = z.coerce.number().int().positive().default(8).parse(one(flags, 'width'));
const budget = z.coerce.number().positive().default(58).parse(one(flags, 'budget'));
const most = z.coerce.number().int().positive().optional().parse(one(flags, 'batches'));
const judges = flags.get('judge') ?? JUDGES;
const ledger = openLedger(out, budget);
mkdirSync(join(out, 'judged'), { recursive: true });

async function judgeAll(judge: string): Promise<void> {
  const model = createEndpointModel({ model: { id: judge, thinking: 'medium' }, dir: out, ledger });
  const path = judgedPath(out, set, judge);
  const done = new Set(readVerdicts(path).map((verdict) => verdict.ref));
  const random = seededRandom(SEED);
  const real = transcriptsOf(out, set);
  const extra = set === 'single' ? planted(real, random) : [];
  const open = [...real, ...extra].filter((talk) => !done.has(talk.ref));
  const batches = batchesOf(open, random).slice(0, most);
  let failed = 0;
  await pool(batches, width, async (talks) => {
    const [first] = talks;
    if (first === undefined || failed >= 5) return;
    const system = `${RUBRIC}\n\n${set === 'single' ? SINGLE_ANSWER : TALK_ANSWER}`;
    const content = `${cardOf(first.lang, first.scene)}\n\n${textOf(talks)}`;
    for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
      // The second try differs in one word, so the kept answer of the first one is not read again.
      const answer = await model.generate({
        system,
        messages: [{ role: 'user', content: attempt === 1 ? content : `${content}\n\nJSON only.` }],
        maxTokens: 4000,
        temperature: 0,
      });
      const verdicts = verdictsOf(answer.text, set, talks);
      if (verdicts === null) continue;
      appendFileSync(path, verdicts.map((verdict) => `${JSON.stringify(verdict)}\n`).join(''));
      return;
    }
    failed += 1;
    console.error(`${judge}: no usable answer for ${talks.map((talk) => talk.ref).join(' ')}`);
  });
  console.log(`${judge} ${set}: ${batches.length} requests, ${failed} failed, ${ledger.spent().toFixed(2)} dollars`);
}

await Promise.all(judges.map(judgeAll));
