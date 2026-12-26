/**
 * The version of the prompts is stored in every course, so that a fault can be traced to the text that made it.
 * The descriptions in the schemas are read by the models too.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import { z } from 'zod';

import { partDraft, planDraft, rulingDraft, solverDraft, wrongCheckDraft } from '#app/lib/own-course/draft';
import { partPrompt, planPrompt, PROMPT_VERSION, rulingPrompt, solverPrompt, wholePrompt, wrongCheckPrompt, type CourseWish } from '#app/lib/own-course/prompts';
import { LANGS } from '#app/lib/lang';
import { PART, PLAN } from './fixtures';

/** When the hash changes: raise PROMPT_VERSION in prompts.ts, then write both here. */
const PINNED = { version: 3, hash: '2Pp1lV7dZK0lxMI6_oGbXJGTIxRagVX_qtdqD8wDywU' };

function everyText(): string {
  const prompts = LANGS.flatMap((lang) =>
    (['en', 'de'] as const).map((explainIn) => {
      const wish: CourseWish = { request: 'a wish', lang, explainIn, level: 'A2', asked: { question: 'which?', answer: 'this' } };
      return [
        planPrompt(wish),
        partPrompt({ wish, plan: PLAN, index: 0, note: 'a note' }),
        solverPrompt({ wish, tasks: [] }),
        wrongCheckPrompt({ wish, tasks: [] }),
        rulingPrompt({ wish, part: PART, doubts: [] }),
        wholePrompt({ ...wish, level: null }),
      ];
    }),
  );
  return JSON.stringify([prompts, [planDraft, partDraft, solverDraft, wrongCheckDraft, rulingDraft].map((schema) => z.toJSONSchema(schema))]);
}

describe('the prompts', () => {
  it('have a new version when a text of them changes', () => {
    const hash = createHash('sha256').update(everyText()).digest('base64url');

    assert.deepEqual({ version: PROMPT_VERSION, hash }, PINNED);
  });
});
