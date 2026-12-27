/**
 * The version of the prompts is stored in every course, so that a fault can be traced to the text that made it.
 * The descriptions in the schemas are read by the models too.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import { z } from 'zod';

import { MODEL_CLASSES } from '#app/lib/ai/tutor/ask-table';
import { jsonAskOf, partDraft, planDraft, readingDraft, rulingDraft, solverDraft, wrongCheckDraft } from '#app/lib/own-course/draft';
import { MAKER_THINKING, WRITER_FORM } from '#app/lib/own-course/maker-port';
import { partPrompt, planPrompt, PROMPT_VERSION, readingPrompt, rulingPrompt, solverPrompt, wholePrompt, wrongCheckPrompt, type CourseWish } from '#app/lib/own-course/prompts';
import { SHELVES } from '#app/lib/own-course/reading';
import { ITEMS_PER_PART } from '#app/lib/own-course/format';
import { LANGS } from '#app/lib/lang';
import { PART, PLAN } from './fixtures';

const DRAFTS = [planDraft, partDraft, solverDraft, wrongCheckDraft, readingDraft, rulingDraft];

/** When the hash changes: raise PROMPT_VERSION in prompts.ts, then write both here. */
const PINNED = { version: 6, hash: 'jo4LeyI4NOnsYTcrMUN0ipd2e0rLob5BRsOdpx9pAkc' };

function everyText(): string {
  const prompts = LANGS.flatMap((lang) =>
    (['en', 'de'] as const).map((explainIn) => {
      const wish: CourseWish = { request: 'a wish', lang, explainIn, level: 'A2', asked: { question: 'which?', answer: 'this' } };
      const written = MODEL_CLASSES.flatMap((writer) => [
        planPrompt(wish, { writer, size: 'course' }),
        planPrompt(wish, { writer, size: 'lesson' }),
        partPrompt({ wish, plan: PLAN, index: 0, writer, note: 'a note' }),
      ]);
      const checked = [solverPrompt({ wish, tasks: [] }), wrongCheckPrompt({ wish, tasks: [] }), readingPrompt({ wish, lines: SHELVES.map((shelf, n) => ({ n, shelf, text: 'a line' })) }), rulingPrompt({ wish, part: PART, doubts: [], texts: [] })];
      return { written, checked, whole: wholePrompt({ ...wish, level: null }) };
    }),
  );
  return JSON.stringify([prompts, DRAFTS.map((schema) => z.toJSONSchema(schema)), WRITER_FORM, MAKER_THINKING]);
}

describe('the prompts', () => {
  it('have a new version when a text of them changes', () => {
    const hash = createHash('sha256').update(everyText()).digest('base64url');

    assert.deepEqual({ version: PROMPT_VERSION, hash }, PINNED);
  });

  it('ask with schemas that every provider takes', () => {
    // It throws for one that some provider would refuse.
    for (const [index, draft] of DRAFTS.entries()) assert.equal(jsonAskOf(`step:${index}`, draft).name, `step_${index}`);
  });

  it('ask a small writer for fewer exercises, and still for more than a part needs', () => {
    const wish: CourseWish = { request: 'a wish', lang: 'tr', explainIn: 'en', level: null };
    const asked = MODEL_CLASSES.map((writer) => Number(/: (\d+) exercises/u.exec(partPrompt({ wish, plan: PLAN, index: 0, writer }).system)?.[1]));

    assert.deepEqual(asked, [11, 14, 14]);
    assert.ok(Math.min(...asked) > ITEMS_PER_PART.min);
  });
});
