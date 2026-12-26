/**
 * The gate run (DESIGN.md 11). In order:
 *
 *   1. run.ts --packs <folder> --tier c|d --out <folder> [--feature x] [--target y] [--limit n] [--port n]
 *      asks the on-device model every test item and writes <out>/run-<tier>.jsonl. A stopped run goes on.
 *   2. blind.ts --runs run-c.jsonl [run-d.jsonl] --out <folder>
 *      writes blind.json for the reader and key.json, which the reader does not see.
 *   3. judges (optional, any model reads blind.json and writes [{ n, letter, wrong, misfit, note }]), or
 *      read.ts --blind blind.json --lang de --out <folder>, a page a fluent person reads, which saves reader-de.json.
 *   4. score.ts --runs run-c.jsonl --key key.json --reader reader-de.json [--judges j1.json j2.json]
 *      [--without talk] --out app/lib/ai/gates.json
 *
 * Each script runs with: node --import tsx scripts/ai-gates/<name>.ts
 * Tier c needs WebGPU, tier d a laptop without it. --packs is a folder with manifest.json and the pack files.
 */
import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { z } from 'zod';

import { LANGS } from '#app/lib/lang';
import { must, one, parseFlags } from './args';
import { launchChrome, type Page } from './chrome';
import { itemsHash, promptHash, type Hashes } from './hash';
import { FEATURES, listItemFiles } from './items';
import { appendRunLine, doneKeys, openRunFile } from './lines';
import { replySchema } from './page/protocol';
import { answerJob, lineOf, openJobs, planJobs, type Ask } from './runner';
import { serve } from './server';

const PORT = 4763;

const WEBGPU_FLAGS = [
  '--enable-unsafe-webgpu',
  '--enable-features=Vulkan,WebGPU',
  '--ignore-gpu-blocklist',
  '--enable-gpu',
];

const optionsSchema = z.object({
  packs: z.string(),
  tier: z.enum(['c', 'd']),
  out: z.string(),
  feature: z.enum(FEATURES).optional(),
  target: z.enum(LANGS).optional(),
  limit: z.coerce.number().int().positive().optional(),
  port: z.coerce.number().int().positive(),
});

export function parseRunOptions(argv: readonly string[]): z.infer<typeof optionsSchema> {
  const flags = parseFlags(argv, ['packs', 'tier', 'out', 'feature', 'target', 'limit', 'port']);
  return optionsSchema.parse({
    packs: must(flags, 'packs'),
    tier: must(flags, 'tier'),
    out: must(flags, 'out'),
    feature: one(flags, 'feature'),
    target: one(flags, 'target'),
    limit: one(flags, 'limit'),
    port: one(flags, 'port') ?? PORT,
  });
}

/** Read once: a file edited while the run goes on would tie old answers to new code. */
function fixedHashes(): Hashes {
  const seen = new Map<string, string>();
  const once = (key: string, make: () => string) => {
    const value = seen.get(key) ?? make();
    seen.set(key, value);
    return value;
  };
  return {
    prompt: (feature) => once(feature, () => promptHash(feature)),
    items: (feature, target) => once(`${feature}.${target}`, () => itemsHash(feature, target)),
  };
}

function askOn(page: Page): Ask {
  return async (request) => {
    const answer = await page.evaluate(`window.gateCall(${JSON.stringify(JSON.stringify(request))})`);
    return replySchema.parse(JSON.parse(z.string().parse(answer)));
  };
}

async function run(argv: readonly string[]): Promise<void> {
  const options = parseRunOptions(argv);
  const out = resolve(options.out);
  const packs = resolve(options.packs);
  mkdirSync(out, { recursive: true });

  const hashes = fixedHashes();
  const files = listItemFiles({ feature: options.feature, target: options.target });
  const jobs = planJobs(files, options.limit);
  if (jobs.length === 0) throw new Error('No items match these filters.');
  // Hashed before the build, so the page cannot be newer than what its lines say.
  for (const job of jobs) {
    hashes.prompt(job.feature);
    hashes.items(job.feature, job.target);
  }

  const pageDir = join(out, 'page');
  rmSync(pageDir, { recursive: true, force: true });
  await build({
    configFile: join(import.meta.dirname, 'page/vite.config.ts'),
    build: { outDir: pageDir },
    logLevel: 'warn',
  });

  const server = await serve({ page: pageDir, packs, port: options.port });
  try {
    // The profile keeps the downloaded model. The port is part of its origin, so it stays the same.
    const chrome = await launchChrome({
      dir: out,
      profile: `profile-${options.tier}`,
      url: server.url,
      flags: options.tier === 'c' ? WEBGPU_FLAGS : [],
      log: (line) => console.log(`  [page] ${line.slice(0, 300)}`),
    });
    try {
      const ask = askOn(chrome.page);
      const { tier } = await ask({ kind: 'capability' });
      if (tier !== options.tier) {
        throw new Error(`This browser is tier ${tier}, not ${options.tier}. Nothing was run.`);
      }
      const { modelId } = await ask({ kind: 'prepare' });
      if (modelId === undefined) throw new Error('The page loaded no model.');

      const path = join(out, `run-${options.tier}.jsonl`);
      const identity = { tier: options.tier, modelId };
      const open = openJobs(jobs, identity, doneKeys(openRunFile(path), hashes));
      console.log(`${jobs.length - open.length} of ${jobs.length} answers are there, ${open.length} to make.`);
      const started = Date.now();
      for (const [index, job] of open.entries()) {
        const startedAt = new Date().toISOString();
        const answer = await answerJob(job, ask);
        appendRunLine(path, lineOf({ job, answer, run: identity, hashes, startedAt }));
        const perItem = ((Date.now() - started) / 1000 / (index + 1)).toFixed(1);
        console.log(
          `${index + 1}/${open.length} ${job.feature} ${job.target}<${job.source ?? '-'} ${job.item.id} (${perItem} s per item)`,
        );
      }
    } finally {
      await chrome.close();
    }
  } finally {
    await server.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await run(process.argv.slice(2));
