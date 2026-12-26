import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { pastePrompt, readPasted } from '#app/lib/own-course/paste';
import { PART, PLAN, WISH } from './fixtures';

const OPTIONS = { wish: WISH, courseId: 'abcdefgh12345678', day: '2026-12-26' };
const WHOLE = { ...PLAN, parts: [{ ...PART, title: 'At home', goal: 'Say where you are.' }] };

describe('copy the prompt, paste the answer', () => {
  it('asks for the whole course in one prompt that holds the wish and the schema', () => {
    const prompt = pastePrompt(WISH);

    assert.match(prompt, /the ending -de/u);
    assert.match(prompt, /"parts"/u);
  });

  it('finds the course between the words of a chat, and says that no second reader saw it', () => {
    const answer = `Sure {really}. Here it is:\n\`\`\`json\n${JSON.stringify(WHOLE)}\n\`\`\`\nHave fun.`;

    const pasted = readPasted(answer, OPTIONS);

    assert.ok(pasted.ok);
    assert.equal(pasted.course.checked.solvedBlind, 0);
    assert.equal(pasted.course.parts[0]?.items.length, 10);
  });

  it('drops an exercise that code proves wrong or cannot read', () => {
    const [first, second, ...rest] = PART.items;
    const broken = { type: 'gap', sentence: 'no gap here', answers: ['a'], meaning: 'x', wrong: [] };
    const items = [broken, { nonsense: true }, first, second, ...rest];

    const pasted = readPasted(JSON.stringify({ ...WHOLE, parts: [{ ...WHOLE.parts[0], items }] }), OPTIONS);

    assert.ok(pasted.ok);
    assert.equal(pasted.course.checked.dropped, 2);
  });

  it('says that a cut answer cannot be read', () => {
    assert.deepEqual(readPasted(JSON.stringify(WHOLE).slice(0, 500), OPTIONS), { ok: false, problem: 'unreadable' });
  });
});
