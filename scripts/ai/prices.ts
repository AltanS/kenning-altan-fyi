/**
 * Cuts our bundled list of models out of a copy of models.dev: what a model costs, how much it takes, and how it is
 * asked. The list answers before a learner connects anything, and wherever a provider does not say (model-info.ts).
 *
 *   curl -o <file> https://models.dev/api.json
 *   node --import tsx scripts/ai/prices.ts <file> <day of the copy, 2026-12-27>
 *
 * THE COPY IS PINNED BY ITS RESULT: prices.json lies in the repository with the day and the hash of its source, and a
 * build never reads the site. models.dev is under the MIT licence, and its notice goes along in the file.
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

import { z } from 'zod';

import type { BundledRow } from '#app/lib/ai/model/prices';
import type { Effort } from '#app/lib/ai/model/port';

const OUT = new URL('../../app/lib/ai/model/prices.json', import.meta.url);
const PROVIDERS = ['openrouter', 'anthropic', 'openai', 'google', 'mistral'] as const;

const NOTICE =
  'MIT License. Copyright (c) 2025 models.dev. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';

const modelSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string().optional(),
  reasoning: z.boolean(),
  reasoning_options: z.array(z.object({ type: z.string(), values: z.array(z.string().nullable()).optional() })).optional(),
  structured_output: z.boolean().optional(),
  modalities: z.object({ input: z.array(z.string()), output: z.array(z.string()) }),
  limit: z.object({ context: z.number(), output: z.number() }),
  cost: z.object({ input: z.number(), output: z.number() }).optional(),
});
type SiteModel = z.infer<typeof modelSchema>;

const siteSchema = z.object({
  openrouter: z.object({ models: z.record(z.string(), modelSchema) }),
  anthropic: z.object({ models: z.record(z.string(), modelSchema) }),
  openai: z.object({ models: z.record(z.string(), modelSchema) }),
  google: z.object({ models: z.record(z.string(), modelSchema) }),
  mistral: z.object({ models: z.record(z.string(), modelSchema) }),
});

const EFFORTS: readonly Effort[] = ['none', 'minimal', 'low', 'medium', 'high'];

/** null: it thinks, and the site does not say how to tell it how much. */
function effortsOf({ reasoning, reasoning_options: options = [] }: SiteModel): Effort[] | null {
  if (!reasoning) return [];
  const listed = options.flatMap(({ values }) => values ?? []);
  const canBeOff = options.some(({ type }) => type === 'toggle');
  if (listed.length > 0) return EFFORTS.filter((effort) => listed.includes(effort) || (effort === 'none' && canBeOff));
  return canBeOff ? ['none', 'low', 'medium', 'high'] : null;
}

/** A model that writes text for a price that somebody has told. The ones that a provider is about to end stay out. */
function isOfUse({ status, modalities, cost }: SiteModel): boolean {
  return status !== 'deprecated' && cost !== undefined && cost.input >= 0 && cost.output >= 0 && modalities.input.includes('text') && modalities.output.includes('text');
}

/** 0 stands for "no such number" on the site. */
const known = (tokens: number): number | null => (tokens > 0 ? tokens : null);

function rowOf(provider: BundledRow[0], model: SiteModel): BundledRow {
  const { id, name, cost, limit, structured_output: isStrict } = model;
  const efforts = effortsOf(model);
  const schema = isStrict === undefined ? null : isStrict ? 'strict' : 'json';
  return [provider, id, name, cost?.input ?? null, cost?.output ?? null, known(limit.context), known(limit.output), schema, efforts === null ? null : efforts.join(' ')];
}

const [path, day] = process.argv.slice(2);
if (path === undefined || !/^\d{4}-\d{2}-\d{2}$/u.test(day ?? '')) throw new Error('Usage: prices.ts <copy of models.dev/api.json> <day of the copy>');

const text = await readFile(path, 'utf8');
const site = siteSchema.parse(JSON.parse(text));
const rows = PROVIDERS.flatMap((provider) =>
  Object.values(site[provider].models)
    .filter(isOfUse)
    .toSorted((a, b) => a.id.localeCompare(b.id, 'en'))
    .map((model) => rowOf(provider, model)),
);
const head = { source: 'https://models.dev/api.json', day, sha256: createHash('sha256').update(text).digest('hex'), notice: NOTICE };
const lines = rows.map((row) => '    ' + JSON.stringify(row)).join(',\n');
await writeFile(OUT, JSON.stringify(head, null, 2).replace(/\n\}$/u, ',\n  "rows": [\n' + lines + '\n  ]\n}\n'));
console.log(rows.length + ' models of ' + PROVIDERS.length + ' providers.');
