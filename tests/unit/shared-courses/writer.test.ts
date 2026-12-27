/** Who wrote a course, on the list, on its page and on the page of the owner. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInstance } from 'i18next';

import { listedWords, plainWriter, solvedWords, writtenWords } from '#app/components/shared-courses/writer-words';
import { CATALOGS } from '#app/i18n/catalogs';
import { PROVIDER_IDS } from '#app/lib/ai/model/port';
import { isOnDevice, writerSchema, type CourseWriter } from '#app/lib/shared-courses/writer';

const i18n = createInstance();
await i18n.init({ lng: 'en', resources: CATALOGS, defaultNS: 'own', interpolation: { escapeValue: false } });
const t = i18n.getFixedT('en', ['own', 'tutor']);

const SONNET: CourseWriter = { via: 'anthropic', model: 'anthropic/claude-sonnet-5.6' };
const FLASH: CourseWriter = { via: 'openrouter', model: 'google/gemini-3.8-flash' };
const LOCAL: CourseWriter = { via: 'device', model: 'Gemma 4 E4B' };
const PASTED: CourseWriter = { via: null, model: 'pasted answer' };
const SEVERAL: CourseWriter = { via: null, model: 'one, two' };
const OWN_SERVER: CourseWriter = { via: 'custom', model: 'qwen3.8-27b' };

const written = (writer: CourseWriter, isClaim = false): string =>
  writtenWords({ writer, day: '26 December 2026', isClaim }, t);

describe('who wrote a course', () => {
  it('is named with the place, and as a claim when the course came from elsewhere', () => {
    assert.equal(written(SONNET), 'Written by Claude Sonnet 5.6 at Anthropic on 26 December 2026.');
    assert.equal(written(SONNET, true), 'The file says it was written by Claude Sonnet 5.6 at Anthropic on 26 December 2026.');
    assert.equal(written(LOCAL), "Written by Gemma 4 E4B on a learner's device on 26 December 2026.");
    assert.match(written(LOCAL, true), /^The file says .* on a learner's device/);
  });

  it('has no place where nobody can name one', () => {
    assert.equal(written(SEVERAL), 'Written by one, two on 26 December 2026.');
    assert.equal(written(OWN_SERVER), 'Written by qwen3.8-27b on 26 December 2026.');
    assert.equal(written(PASTED, true), 'The file says it was written in a chat on 26 December 2026.');
  });

  it('has a whole sentence for every provider', () => {
    for (const via of PROVIDER_IDS) {
      for (const sentence of [written({ via, model: 'm' }), listedWords({ via, model: 'm' }, t)]) {
        assert.match(sentence, /^Written by m\b/);
        assert.doesNotMatch(sentence, /\{\{|page\.|null/);
      }
    }
  });

  it('stands in the list as one short line', () => {
    assert.equal(listedWords(SONNET, t), 'Written by Claude Sonnet 5.6');
    assert.equal(listedWords(LOCAL, t), "Written by Gemma 4 E4B on a learner's device");
    assert.equal(listedWords(PASTED, t), 'Written in a chat with a model');
  });

  it('is an id for the owner of the server', () => {
    assert.equal(plainWriter(FLASH), 'google/gemini-3.8-flash (OpenRouter)');
    assert.equal(plainWriter(OWN_SERVER), 'qwen3.8-27b (custom)');
    assert.equal(plainWriter(SEVERAL), 'one, two');
  });
});

describe('who solved it', () => {
  const solved = (writer: CourseWriter, solver: CourseWriter): string =>
    solvedWords({ writer, solver, solved: 38, total: 41 }, t);

  it('is the second model and its place', () => {
    assert.equal(
      solved(SONNET, FLASH),
      'Gemini 3.8 Flash at OpenRouter solved 38 of 41 exercises without seeing the answers.',
    );
    assert.match(solved(SONNET, LOCAL), /^Gemma 4 E4B on a device solved 38 of 41/);
    assert.match(solved(SONNET, SEVERAL), /^one, two solved 38 of 41/);
  });

  it('is called the same model when it is, because that check is worth less', () => {
    assert.match(solved(LOCAL, LOCAL), /^The same model solved 38 of 41 .* misses its own mistakes more often\./);
    assert.doesNotMatch(solved({ ...FLASH, via: 'google' }, FLASH), /The same model/);
  });
});

describe('what the server says about the writer', () => {
  it('does not break the list when it names a provider that this app does not know', () => {
    assert.deepEqual(writerSchema.parse({ via: 'someone-new', model: 'm' }), { via: null, model: 'm' });
    assert.ok(!isOnDevice({ via: null, model: 'm' }));
  });

  it('reads the first form too, which was the name alone', () => {
    assert.deepEqual(writerSchema.parse('vendor/writer'), { via: 'openrouter', model: 'vendor/writer' });
  });
});
