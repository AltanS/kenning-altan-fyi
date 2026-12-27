/**
 * The tutor bench on a model in Chrome on this machine, over WebGPU.
 *
 *   node --env-file=<.env> --import tsx scripts/tutor-bench/device.ts --out <folder> --packs <folder>
 *     --model <file.litertlm> --set single talks other [--way A B] [--lines n]
 *
 * --packs holds the model files and the engine folder litert-lm.<hash>. The key is only for the learner of the
 * whole talks. Memory goes to <out>/memory.jsonl.
 */
import { appendFileSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { z } from 'zod';

import { must, one, parseFlags } from '../ai-gates/args';
import { launchChrome } from '../ai-gates/chrome';
import { replySchema, type PageRequest } from '../ai-gates/page/protocol';
import type { Ask } from '../ai-gates/runner';
import { serve } from '../ai-gates/server';
import { WAYS, type Way } from './ways';
import { createEndpointModel, openLedger } from './endpoint';
import { LEARNER_MODEL } from './learner';
import { readGraphics, readMemory, type Memory } from './memory';
import { runSet } from './run-set';

const PORT = 4767;
const SAMPLE_MS = 2000;
const WEBGPU_FLAGS = [
  '--enable-unsafe-webgpu',
  '--enable-features=Vulkan,WebGPU',
  '--ignore-gpu-blocklist',
  '--enable-gpu',
];

/** What the bench page takes besides the requests of the device run. */
type BenchRequest =
  { kind: 'bench-load'; file: string; bytes: number; engine: string } | { kind: 'bench-way'; way: Way };

/** What a line of memory.jsonl may hold besides the sample. */
interface Note {
  seconds: number;
  peakGraphics: number;
  peakProcesses: number;
}

const flags = parseFlags(process.argv.slice(2), ['out', 'packs', 'model', 'set', 'way', 'lines', 'budget']);
const out = resolve(must(flags, 'out'));
const packs = resolve(must(flags, 'packs'));
const file = must(flags, 'model');
const sets = z.array(z.enum(['single', 'talks', 'other'])).parse(flags.get('set'));
const ways = z.array(z.enum(WAYS)).parse(flags.get('way') ?? ['A', 'B']);
const lines = z.coerce.number().int().positive().optional().parse(one(flags, 'lines'));
const budget = z.coerce.number().positive().default(58).parse(one(flags, 'budget'));

const engine = readdirSync(packs).find((name) => name.startsWith('litert-lm.'));
if (engine === undefined) throw new Error(`No engine folder in ${packs}.`);

mkdirSync(out, { recursive: true });
const pageDir = join(out, 'device', 'page');
rmSync(pageDir, { recursive: true, force: true });
await build({
  configFile: join(import.meta.dirname, 'page/vite.config.ts'),
  build: { outDir: pageDir },
  logLevel: 'warn',
});

const ledger = openLedger(out, budget);
const learnerModel = createEndpointModel({ model: { id: LEARNER_MODEL, thinking: 'low' }, dir: out, ledger });

const server = await serve({ page: pageDir, packs, port: PORT });
try {
  const graphicsBefore = readGraphics();
  const chrome = await launchChrome({
    dir: join(out, 'device'),
    profile: `profile-${file}`,
    url: server.url,
    flags: WEBGPU_FLAGS,
    log: (line) => console.log(`  [page] ${line.slice(0, 300)}`),
  });
  const peak: Memory = { graphics: 0, processes: 0 };
  const sample = () => {
    const now = readMemory(chrome.pid);
    peak.graphics = Math.max(peak.graphics, now.graphics - graphicsBefore);
    peak.processes = Math.max(peak.processes, now.processes);
    return now;
  };
  const timer = setInterval(sample, SAMPLE_MS);
  try {
    const call = async (request: PageRequest | BenchRequest) => {
      const answer = await chrome.page.evaluate(`window.benchCall(${JSON.stringify(JSON.stringify(request))})`);
      return replySchema.parse(JSON.parse(z.string().parse(answer)));
    };
    const note = (moment: string, extra: Partial<Note> = {}) => {
      const now = sample();
      const row = { model: file, moment, graphics: now.graphics - graphicsBefore, processes: now.processes, ...extra };
      appendFileSync(join(out, 'memory.jsonl'), `${JSON.stringify(row)}\n`);
      console.log(JSON.stringify(row));
    };
    note('browser');
    const loaded = await call({ kind: 'bench-load', file, bytes: statSync(join(packs, file)).size, engine });
    note('loaded', { seconds: loaded.ms / 1000 });
    const ask: Ask = call;
    for (const set of sets) {
      for (const way of ways) {
        await call({ kind: 'bench-way', way });
        const who = { model: file, way };
        const { made, failed } = await runSet({ out, set, lines, who, asker: () => ask, learnerModel, width: 1 });
        console.log(`${file} ${way} ${set}: ${made} made, ${failed} failed`);
        note(`after ${set} ${way}`);
      }
    }
    note('peak', { peakGraphics: peak.graphics, peakProcesses: peak.processes });
  } finally {
    clearInterval(timer);
    await chrome.close();
  }
} finally {
  await server.close();
}
