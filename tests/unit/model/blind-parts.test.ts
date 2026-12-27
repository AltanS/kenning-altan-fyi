/** Real answers of two models for the matched parts (DESIGN.md 10.4), through the check as it is now. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { createSentenceParts } from '#app/lib/ai/tutor/note-moves';
import { infoOf } from '#app/lib/ai/tutor/results';
import { LANGS } from '#app/lib/lang';
import { createFakeModelPort, FAKE_MODELS } from '../../support/fake-model-port';
import fixture from './parts.fixture.json';
import { GEMMA } from './small-tutor';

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

const ON_DEVICE = { ...GEMMA, ref: FAKE_MODELS.small.ref };

/** An answer that no part may be shown of is no fault: the screen says that there is nothing to show. */
async function isShown({ answer, sentence, lang, translation, translationLang }: Item): Promise<boolean> {
  const parts = createSentenceParts({
    port: createFakeModelPort([{ text: answer }]),
    info: infoOf,
    model: async () => ON_DEVICE,
  });
  const found = await parts({ sentence, lang, translation, translationLang });
  assert.equal(found.state, 'ok');
  return found.value.length > 0;
}

async function leftOutOf(name: Item['model']): Promise<string[]> {
  const own = items.filter((item) => item.model === name);
  const seen = await Promise.all(own.map(async (item) => ({ id: idOf(item), isShown: await isShown(item) })));
  return seen.filter((item) => !item.isShown).map(({ id }) => id);
}

describe('matched parts on real model answers', () => {
  it('holds 64 answers of each model', () => {
    for (const name of ['e4b', 'e2b'] as const) {
      assert.equal(items.filter((item) => item.model === name).length, 64);
    }
  });

  // DESIGN 10.4 says 62 of 64. The rule on empty sides takes 161A away, check-parts.ts one more.
  it('shows the parts of 60 of 64 answers of E4B', async () => {
    const left = [
      // One line that matches the whole sentence: fewer than two parts.
      '148A',
      '181A',
      // The last line is "zu Hause =", with nothing on the right side.
      '161A',
      // check-parts.ts: "the door" has no part.
      '4B',
    ];
    assert.deepEqual((await leftOutOf('e4b')).toSorted(), left.toSorted());
  });

  it('shows the parts of 53 of 64 answers of E2B', async () => {
    const left = [
      // Each of these is one line that matches the whole sentence: fewer than two parts.
      '3A',
      '25A',
      '29B',
      '31A',
      '148B',
      '172A',
      // check-parts.ts from here on. "hiç = kein": a negation on one side of a part only.
      '125B',
      // A word with a meaning has no part: "my", "ältere", "mit", "hat". Not all of these matches are wrong.
      '89B',
      '135B',
      '137A',
      '193B',
    ];
    assert.deepEqual((await leftOutOf('e2b')).toSorted(), left.toSorted());
  });

  it('leaves out 161 answer A because a side is empty', async () => {
    const item = itemOf('161A');
    assert.match(item.answer, /=\s*$/m);
    assert.equal(await isShown(item), false);
  });

  it('cannot see every wrong pairing: 40B passes, although the judges called it wrong', async () => {
    // A guard knows where words stand, not what they mean. Only a gate with a reader covers this.
    assert.equal(await isShown(itemOf('40B')), true);
  });
});
