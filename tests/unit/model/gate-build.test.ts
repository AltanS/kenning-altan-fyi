import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { gatesMode } from '#app/lib/ai/gates';
import { parseFlags } from '../../../scripts/ai-gates/args';
import { REPO_DIR } from '../../../scripts/ai-gates/hash';
import { listItemFiles } from '../../../scripts/ai-gates/items';
import { openRunFile } from '../../../scripts/ai-gates/lines';
import type { PageReply, PageRequest } from '../../../scripts/ai-gates/page/protocol';
import { answerJob, askAgainOnce, planJobs } from '../../../scripts/ai-gates/runner';
import { serve } from '../../../scripts/ai-gates/server';

const read = (path: string) => readFileSync(join(REPO_DIR, path), 'utf8');

describe('the production build', () => {
  it('never turns the preview on', () => {
    const files = readdirSync(REPO_DIR).filter((name) => name.startsWith('Dockerfile'));
    assert.ok(files.length > 0);
    for (const path of [...files, 'bay.toml', '.env.example']) assert.ok(!read(path).includes('AI_GATES'), path);
  });

  it('enforces the gates when the variable is not set', () => {
    assert.equal(
      gatesMode(() => String(process.env.AI_GATES_OF_NO_BUILD)),
      'enforced',
    );
  });

  it('asks no model for why', () => {
    const union = /export type ModelFeature = ([^;]+);/.exec(read('app/lib/ai/contracts.ts'))?.[1] ?? '';
    assert.deepEqual(
      union.split('|').map((name) => name.trim()),
      ["'explain-sentence'", "'more-examples'", "'talk'", "'translate'"],
    );
    const names = readdirSync(join(REPO_DIR, 'app/lib/ai/features'), { recursive: true, encoding: 'utf8' });
    assert.ok(names.every((name) => !/(^|\/)why\b/.test(name)));
  });
});

const reply = (state: PageReply['state'], over: Partial<PageReply> = {}): PageReply => ({
  state,
  shown: null,
  failure: null,
  raw: [],
  ms: 1,
  ...over,
});

function page(states: PageReply['state'][]) {
  const asked: PageRequest['kind'][] = [];
  const ask = async (request: PageRequest) => {
    asked.push(request.kind);
    if (request.kind === 'load') return reply('ok');
    return reply(states.shift() ?? 'ok');
  };
  return { ask, asked };
}

const request: PageRequest = { kind: 'translate', text: 'x', from: 'de', to: 'tr' };

describe('a run', () => {
  it('loads a stopped model once more and asks again', async () => {
    const { ask, asked } = page(['stopped']);
    assert.equal((await askAgainOnce(ask, request)).state, 'ok');
    assert.deepEqual(asked, ['translate', 'load', 'translate']);
  });

  it('ends at the second stop and at another tab', async () => {
    await assert.rejects(askAgainOnce(page(['stopped', 'absent']).ask, request), /stopped twice/);
    await assert.rejects(askAgainOnce(page(['other-tab']).ask, request), /Another tab/);
  });

  it('runs every item against every source language of its target', () => {
    const jobs = planJobs(listItemFiles({ feature: 'explain-sentence' }), 2);
    const pairs = new Set(jobs.map((job) => `${job.target}>${job.source}`));
    assert.equal(jobs.length, 16);
    assert.deepEqual([...pairs].toSorted(), ['de>en', 'de>tr', 'en>de', 'en>tr', 'es>de', 'es>en', 'tr>de', 'tr>en']);
  });

  it('keeps a turn with its raw answers and ends the talk when the partner does', async () => {
    const scene = { id: 's', lang: 'de', address: 'Sie' } as const;
    const talk = {
      role: 'r',
      facts: ['f'],
      lines: ['a', 'b', 'c'],
      unknown: 'u',
      opening: 'o',
      close: 'c',
      maxTurns: 5,
    };
    const replies = [
      reply('ok'),
      reply('ok', {
        raw: [{ text: 'Ja.', finish: 'stop', ms: 1, tokens: 3 }],
        turn: { line: 'Ja.', aside: null, ended: true },
      }),
    ];
    const answer = await answerJob(
      {
        feature: 'talk',
        target: 'de',
        source: null,
        item: { id: 's#1', scene: { ...scene, talk: { ...talk, matters: [] } }, says: ['eins', 'zwei'] },
      },
      async () => replies.shift() ?? reply('stopped'),
    );
    assert.equal(answer.turns?.length, 1);
    assert.deepEqual(answer.turns?.[0].by, ['Ja.']);
    assert.equal(answer.tokens, 3);
  });

  it('cuts a half written line away before it goes on', () => {
    const folder = mkdtempSync(join(tmpdir(), 'gate-'));
    try {
      const path = join(folder, 'run-c.jsonl');
      writeFileSync(path, '{"tier":');
      assert.deepEqual(openRunFile(path), []);
      assert.equal(readFileSync(path, 'utf8'), '');
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('takes every value up to the next flag', () => {
    const flags = parseFlags(['--runs', 'a', 'b', '--out', 'c'], ['runs', 'out']);
    assert.deepEqual(flags.get('runs'), ['a', 'b']);
    assert.throws(() => parseFlags(['--nope'], ['runs']), /Unknown/);
  });
});

describe('the gate server', () => {
  it('serves ranges of a pack, and nothing outside its folders', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'gate-'));
    mkdirSync(join(folder, 'packs'));
    writeFileSync(join(folder, 'packs/a.bin'), '0123456789');
    writeFileSync(join(folder, 'secret'), 'no');
    const server = await serve({ page: join(folder, 'page'), packs: join(folder, 'packs'), port: 0 });
    try {
      const part = await fetch(`${server.url}packs/a.bin`, { headers: { range: 'bytes=2-4' } });
      assert.deepEqual([part.status, await part.text()], [206, '234']);
      assert.equal(part.headers.get('document-isolation-policy'), 'isolate-and-credentialless');
      assert.equal((await fetch(`${server.url}packs/%2e%2e%2fsecret`)).status, 404);
    } finally {
      await server.close();
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
