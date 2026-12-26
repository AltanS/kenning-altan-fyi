/** Real answers of two models for the matched parts (DESIGN.md 10.4), through the check as it is now. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import type { LanguageModel } from '#app/lib/ai/contracts';
import { createExplainSentence } from '#app/lib/ai/features/explain-sentence';
import { LANGS } from '#app/lib/lang';
import fixture from './parts.fixture.json';

const items = z
  .array(
    z.object({
      n: z.number(),
      side: z.enum(['A', 'B']),
      model: z.enum(['e4b', 'e2b']),
      lang: z.enum(LANGS),
      translationLang: z.enum(LANGS),
      sentence: z.string(),
      translation: z.string(),
      answer: z.string(),
    }),
  )
  .parse(fixture);

type Item = (typeof items)[number];

const idOf = (item: Item) => `${item.n}${item.side}`;

function itemOf(id: string): Item {
  const item = items.find((candidate) => idOf(candidate) === id);
  if (item === undefined) throw new Error(`no item ${id}`);
  return item;
}

async function check(item: Item): Promise<string> {
  const model: LanguageModel = {
    modelId: 'fake@1',
    runtime: 'litert',
    status: async () => ({ state: 'ready' }),
    load: async () => {},
    generate: async () => ({ text: item.answer, finish: 'stop', stats: { ttftMs: 1, tokens: 1, tps: 1 } }),
    unload: async () => {},
  };
  const explain = createExplainSentence({ model: async () => model, gate: { decide: () => 'open' } });
  const answer = await explain.parts(item);
  if (answer.state === 'refused') return answer.failure;
  return answer.state;
}

async function refusedOf(name: Item['model']): Promise<Record<string, string>> {
  const own = items.filter((item) => item.model === name);
  const outcomes = await Promise.all(own.map(async (item) => [idOf(item), await check(item)] as const));
  return Object.fromEntries(outcomes.filter(([, outcome]) => outcome !== 'ok'));
}

describe('matched parts on real model answers', () => {
  it('holds 64 answers of each model', () => {
    for (const name of ['e4b', 'e2b'] as const) {
      assert.equal(items.filter((item) => item.model === name).length, 64);
    }
  });

  // DESIGN 10.4 says 62 of 64. The rule on empty sides takes 161A away, check-parts.ts one more.
  it('shows the parts of 60 of 64 answers of E4B', async () => {
    assert.deepEqual(await refusedOf('e4b'), {
      // One line that matches the whole sentence: fewer than two parts.
      '148A': 'not-in-sentence',
      '181A': 'not-in-sentence',
      // The last line is "zu Hause =", with nothing on the right side.
      '161A': 'empty',
      // check-parts.ts: "the door" has no part.
      '4B': 'not-in-sentence',
    });
  });

  it('shows the parts of 53 of 64 answers of E2B', async () => {
    assert.deepEqual(await refusedOf('e2b'), {
      // Each of these is one line that matches the whole sentence: fewer than two parts.
      '3A': 'not-in-sentence',
      '25A': 'not-in-sentence',
      '29B': 'not-in-sentence',
      '31A': 'not-in-sentence',
      '148B': 'not-in-sentence',
      '172A': 'not-in-sentence',
      // check-parts.ts from here on. "hiç = kein": a negation on one side of a part only.
      '125B': 'not-in-sentence',
      // A word with a meaning has no part: "my", "ältere", "mit", "hat". Not all of these matches are wrong.
      '89B': 'not-in-sentence',
      '135B': 'not-in-sentence',
      '137A': 'not-in-sentence',
      '193B': 'not-in-sentence',
    });
  });

  it('refuses 161 answer A because a side is empty', async () => {
    const item = itemOf('161A');
    assert.match(item.answer, /=\s*$/m);
    assert.equal(await check(item), 'empty');
  });

  it('cannot see every wrong pairing: 40B passes, although the judges called it wrong', async () => {
    // A guard knows where words stand, not what they mean. Only a gate with a reader covers this.
    assert.equal(await check(itemOf('40B')), 'ok');
  });
});
