/** The pack builder: the floors, the same bytes twice, and a manifest shared with the engine packs. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { z } from 'zod';

import type { Unit } from '../../../app/lib/tutor/types.ts';
import { buildContentPacks, writeContentPacks } from '../../../scripts/content/pack/build.ts';
import { eligible, type Eligible } from '../../../scripts/content/pack/eligible.ts';
import { TOPICS } from '../../../content/schema.ts';
import { loadCorpus } from '../../../scripts/content/load.ts';
import { runChecks } from '../../../scripts/content/run.ts';
import { concept, NO_TOOLS, readUnit, writeTree } from './harness.ts';

const concepts = Array.from({ length: 800 }, (_, index) => concept(`c${1000 + index}`, {}, { topic: TOPICS[index % 6] ?? 'home' }));

function units(count: number): Unit[] {
  const base = readUnit('tr');
  return Array.from({ length: count }, (_, index) => ({ ...base, id: `tr.a1.0${index + 1}`, order: index + 1, requires: [] }));
}

function content(unitCount: number): Eligible {
  return { units: units(unitCount), scenes: [], concepts, phrases: [], sentences: [], left: [] };
}

const manifestSchema = z.object({ generatedAt: z.string(), packs: z.array(z.looseObject({ id: z.string(), version: z.string(), files: z.array(z.object({ url: z.string(), bytes: z.number(), sha256: z.string() })) })) });
const readManifest = (out: string) => manifestSchema.parse(JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')));
const scratch = (): string => mkdtempSync(join(tmpdir(), 'kenning-packs-'));
const NOW = new Date('2030-01-01T00:00:00Z');

describe('the floors', () => {
  it('ships a course at eight units and not at seven', () => {
    assert.deepEqual(buildContentPacks(content(8), new Map()).files.map((file) => file.entry.id), ['lexicon', 'course-tr']);
    const short = buildContentPacks(content(7), new Map());
    assert.deepEqual(short.files.map((file) => file.entry.id), ['lexicon']);
    assert.ok(short.withheld.some((line) => line.includes('course-tr: under the floor, 7 of 8 units')), short.withheld.join('\n'));
  });

  it('ships nothing without the word list', () => {
    assert.deepEqual(buildContentPacks({ ...content(8), concepts: concepts.slice(0, 799) }, new Map()).files, []);
  });
});

describe('the pack folder', () => {
  it('gets the same bytes from the same content, in any input order, with the hash in each name', () => {
    const [first, second] = [scratch(), scratch()];
    writeContentPacks(first, buildContentPacks(content(8), new Map()), NOW);
    const shuffled = { ...content(8), concepts: concepts.toReversed(), units: units(8).toReversed().toSorted((a, b) => a.order - b.order) };
    writeContentPacks(second, buildContentPacks(shuffled, new Map()), NOW);
    assert.deepEqual(readdirSync(first).toSorted(), readdirSync(second).toSorted());
    for (const name of readdirSync(first)) assert.equal(readFileSync(join(first, name), 'utf8'), readFileSync(join(second, name), 'utf8'), name);
    for (const { files, version } of readManifest(first).packs) {
      const [file] = files;
      assert.ok(file && version.length === 8);
      const body = readFileSync(join(first, file.url.replace('/packs/', '')));
      assert.equal(createHash('sha256').update(body).digest('hex'), file.sha256);
      assert.equal(body.byteLength, file.bytes);
      assert.ok(file.url.includes(file.sha256.slice(0, 8)));
    }
  });

  it('keeps the engine packs, drops a course that fell under the floor, and keeps its date when nothing changed', () => {
    const out = scratch();
    const engine = { id: 'engine-bergamot', kind: 'engine', version: 'abc', files: [], requires: [] };
    writeFileSync(join(out, 'manifest.json'), JSON.stringify({ manifestVersion: 1, generatedAt: 'x', packs: [engine] }));
    writeContentPacks(out, buildContentPacks(content(8), new Map()), NOW);
    assert.deepEqual(readManifest(out).packs.map((pack) => pack.id), ['course-tr', 'engine-bergamot', 'lexicon']);
    writeContentPacks(out, buildContentPacks(content(8), new Map()), new Date('2031-01-01T00:00:00Z'));
    assert.equal(readManifest(out).generatedAt, NOW.toISOString());
    writeContentPacks(out, buildContentPacks(content(7), new Map()), NOW);
    assert.deepEqual(readManifest(out).packs.map((pack) => pack.id), ['engine-bergamot', 'lexicon']);
  });
});

describe('what may go into a pack', () => {
  it('leaves out a unit whose checks did not all run, and names them', async () => {
    const corpus = loadCorpus(writeTree(readUnit('tr')));
    const result = await runChecks(corpus, NO_TOOLS);
    const { units: kept, left } = eligible(corpus, result, { allowUnsolved: false });
    assert.deepEqual(kept, []);
    assert.deepEqual(left, ['unit tr.a1.05: not passed: forms, vocabulary, zemberek, blind2']);
  });
});
