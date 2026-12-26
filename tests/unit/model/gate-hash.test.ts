import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { GateEntry, ModelFeature } from '#app/lib/ai/contracts';
import { GATE_FILE } from '#app/lib/ai/gates';
import { LANGS } from '#app/lib/lang';
import {
  dropStale,
  isCurrent,
  itemsHashOf,
  promptHash,
  REPO_HASHES,
  type Hashes,
} from '../../../scripts/ai-gates/hash';
import { listItemFiles, parseItemFile } from '../../../scripts/ai-gates/items';

const FEATURE = 'app/lib/ai/features/explain-sentence.ts';
const GUARDS = 'app/lib/ai/lm/guards.ts';

const CODE = new Map([
  [
    FEATURE,
    "const PROMPT = 'Match the parts.';\nconst MAX_TOKENS = 110;\nexport const ask = () => [PROMPT, MAX_TOKENS];\n",
  ],
  [GUARDS, 'export function check(text: string) {\n  return text.length > 0;\n}\n'],
]);

const sources = (files: ReadonlyMap<string, string>) => ({
  read: (path: string) => {
    const code = files.get(path);
    assert.ok(code !== undefined, path);
    return code;
  },
  list: (folder: string) =>
    [...files.keys()].filter((path) => path.startsWith(`${folder}/`)).map((path) => path.slice(folder.length + 1)),
});

const changed = (path: string, from: string, to: string) => {
  const code = CODE.get(path) ?? '';
  assert.ok(code.includes(from));
  return new Map([...CODE, [path, code.replace(from, to)]]);
};

const ITEMS = '{"feature":"translate","items":[{"id":"a","text":"Hallo"}]}';

const hashesFor = (files: ReadonlyMap<string, string>, items: string): Hashes => ({
  prompt: (feature) => promptHash(feature, sources(files)),
  items: () => itemsHashOf(items),
});

function entry(hashes: Hashes): GateEntry {
  return {
    modelId: 'm@1',
    feature: 'explain-sentence',
    target: 'de',
    source: 'en',
    tier: 'c',
    samples: 60,
    clean: 60,
    wrong: 0,
    misfit: 0,
    promptHash: hashes.prompt('explain-sentence'),
    itemsHash: hashes.items('explain-sentence', 'de'),
    readBy: '',
    readAt: '',
    pass: false,
  };
}

const left = (files: ReadonlyMap<string, string>, items = ITEMS) =>
  dropStale({ generatedAt: '', entries: [entry(hashesFor(CODE, ITEMS))] }, hashesFor(files, items)).entries.length;

describe('dropStale', () => {
  it('keeps an entry whose code and items are the same', () => {
    assert.equal(left(CODE), 1);
  });

  it('removes it after a changed prompt, guard, limit or item', () => {
    assert.equal(left(changed(FEATURE, 'Match the parts.', 'Match all parts.')), 0);
    assert.equal(left(changed(GUARDS, '> 0', '> 1')), 0);
    assert.equal(left(changed(FEATURE, '110', '111')), 0);
    assert.equal(left(CODE, ITEMS.replace('Hallo', 'Hallo!')), 0);
  });

  it('keeps it after a comment, the formatter or another key order', () => {
    assert.equal(left(changed(FEATURE, 'const MAX_TOKENS', '// The limit.\n/** Tokens. */\nconst MAX_TOKENS')), 1);
    const formatted = changed(FEATURE, "'Match the parts.';", '(\n  "Match the parts."\n);');
    assert.equal(left(formatted), 1);
    assert.equal(left(CODE, '{ "items": [ { "text": "Hallo", "id": "a" } ], "feature": "translate" }'), 1);
  });
});

describe('the talk prompt', () => {
  const files = new Map([
    ['app/lib/ai/features/talk.ts', 'export const a = 1;'],
    ['app/lib/ai/features/talk/prompt.ts', 'export const b = 2;'],
    [GUARDS, 'export const c = 3;'],
    ['app/lib/tutor/check/phrase.ts', 'export const d = 4;'],
  ]);

  it('covers every part of the talk, the guards and the phrase matcher', () => {
    const before = promptHash('talk', sources(files));
    for (const path of files.keys()) {
      const other = new Map([...files, [path, 'export const z = 0;']]);
      assert.notEqual(promptHash('talk', sources(other)), before, path);
    }
  });
});

describe('the folder of a feature', () => {
  const checks = 'app/lib/ai/features/explain-sentence/check-parts.ts';
  const files = new Map([
    ...CODE,
    ['app/lib/ai/features/translate.ts', 'export const a = 1;'],
    [checks, 'export const b = 2;'],
  ]);

  it('belongs to the hash of that feature and of no other', () => {
    const other = new Map([...files, [checks, 'export const b = 3;']]);
    assert.notEqual(promptHash('explain-sentence', sources(other)), promptHash('explain-sentence', sources(files)));
    assert.equal(promptHash('translate', sources(other)), promptHash('translate', sources(files)));
  });
});

const json = (items: string) => `{"feature":"translate","target":"de","seen":true,"items":[${items}]}`;

describe('the committed files', () => {
  it('has only entries of the current code and items', () => {
    for (const made of GATE_FILE.entries) {
      assert.ok(
        isCurrent(made, REPO_HASHES),
        `The entry ${made.feature} ${made.target} ${made.modelId} is of older code or items. ` +
          'Run the gate again, or take the entry out of app/lib/ai/gates.json.',
      );
    }
  });

  const files = listItemFiles({});
  const count = (feature: ModelFeature) => files.filter((file) => file.feature === feature);

  it('has 60 sentences per language, and two files share at most half of them', () => {
    const sets = count('explain-sentence').map((file) => {
      assert.ok(file.feature === 'explain-sentence');
      assert.equal(file.items.length, 60, file.target);
      return new Set(file.items.map((item) => item.texts.en));
    });
    assert.equal(sets.length, LANGS.length);
    for (const [index, one] of sets.entries()) {
      for (const other of sets.slice(index + 1))
        assert.ok([...one].filter((sentence) => other.has(sentence)).length <= 30);
    }
  });

  it('has 30 phrases per language, 20 never tuned, and patterns that find the own sentence', () => {
    for (const file of count('more-examples')) {
      assert.ok(file.feature === 'more-examples');
      assert.equal(file.items.length, 30, file.target);
      assert.ok(file.items.filter((item) => item.tuned !== true).length >= 20, file.target);
      for (const item of file.items) {
        const pattern = new RegExp(item.pattern, 'iu');
        if (item.own !== undefined) assert.match(item.own, pattern, item.id);
      }
    }
    assert.equal(count('more-examples').length, 3);
  });

  it('marks the known translation items as seen', () => {
    const sizes = count('translate').map((file) => [file.target, file.items.length, file.seen]);
    assert.deepEqual(sizes, [
      ['de', 27, true],
      ['tr', 43, true],
    ]);
  });

  it('refuses a file under another name and an id twice', () => {
    const item = '{"id":"a","text":"x"}';
    const expected = { feature: 'translate', target: 'de' } as const;
    assert.throws(() => parseItemFile(json(item), { ...expected, target: 'tr' }), /say/);
    assert.throws(() => parseItemFile(json(`${item},${item}`), expected), /twice/);
  });
});
