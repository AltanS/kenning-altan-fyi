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
import { FEATURES, listItemFiles, parseItemFile } from '../../../scripts/ai-gates/items';

const FEATURE = 'app/lib/ai/features/explain-sentence.ts';
const GUARDS = 'app/lib/ai/lm/guards.ts';

const LITERT = 'app/lib/ai/lm/litert.worker.ts';
const PACKAGE = 'package.json';
const SETUP = [
  [LITERT, 'const SEED = 1;\nexport const run = () => SEED;'],
  ['app/lib/ai/lm/wllama.worker.ts', 'export const threads = 4;'],
  ['app/lib/ai/lm/protocol.ts', 'export interface Job {\n  id: number;\n}\nexport const CONTEXT_TOKENS = 4096;'],
  [PACKAGE, '{"dependencies":{"@litert-lm/core":"1.0.0","@wllama/wllama":"2.0.0","react":"3.0.0"}}'],
] as const;

const CODE = new Map<string, string>([
  ...SETUP,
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

  it('removes it after another setup of the model', () => {
    assert.equal(left(changed(LITERT, 'SEED = 1', 'SEED = 2')), 0);
    assert.equal(left(changed('app/lib/ai/lm/wllama.worker.ts', '4', '8')), 0);
    assert.equal(left(changed('app/lib/ai/lm/protocol.ts', '4096', '2048')), 0);
    assert.equal(left(changed(PACKAGE, '1.0.0', '1.0.1')), 0);
    assert.equal(left(changed(PACKAGE, '2.0.0', '2.0.1')), 0);
  });

  it('keeps it after another type and after another version of an unrelated library', () => {
    assert.equal(left(changed('app/lib/ai/lm/protocol.ts', 'id: number;', 'id: string;')), 1);
    assert.equal(
      left(changed('app/lib/ai/lm/protocol.ts', 'export interface', 'export type A = 1;\nexport interface')),
      1,
    );
    assert.equal(left(changed(PACKAGE, '3.0.0', '3.0.1')), 1);
  });

  it('keeps it after a comment, the formatter or another key order', () => {
    assert.equal(left(changed(FEATURE, 'const MAX_TOKENS', '// The limit.\n/** Tokens. */\nconst MAX_TOKENS')), 1);
    const formatted = changed(FEATURE, "'Match the parts.';", '(\n  "Match the parts."\n);');
    assert.equal(left(formatted), 1);
    assert.equal(left(CODE, '{ "items": [ { "text": "Hallo", "id": "a" } ], "feature": "translate" }'), 1);
  });
});

describe('the talk prompt', () => {
  const setup = new Map<string, string>(SETUP);
  const files = new Map<string, string>([
    ['app/lib/ai/features/talk.ts', 'export const a = 1;'],
    ['app/lib/ai/features/talk/prompt.ts', 'export const b = 2;'],
    [GUARDS, 'export const c = 3;'],
    ['app/lib/tutor/check/phrase.ts', 'export const d = 4;'],
    ['app/lib/tutor/check/normalise.ts', 'export const e = 5;'],
    ['app/lib/ai/translate/segment.ts', 'export const f = 6;'],
  ]);

  it('covers every part of the talk, the guards and the phrase matcher', () => {
    const before = promptHash('talk', sources(new Map([...setup, ...files])));
    for (const path of files.keys()) {
      const other = new Map([...setup, ...files, [path, 'export const z = 0;']]);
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
  it('have a hash for each feature', () => {
    for (const feature of FEATURES) assert.match(REPO_HASHES.prompt(feature), /^sha256:/, feature);
  });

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

  // A refused answer is not read, so 60 answers to read need more than 60 sentences.
  it('has 72 fresh sentences per open language, and two files share at most half of them', () => {
    const sets = count('explain-sentence').map((file) => {
      assert.ok(file.feature === 'explain-sentence');
      assert.equal(file.items.length, file.target === 'tr' ? 60 : 72, file.target);
      return new Set(file.items.map((item) => item.texts.en));
    });
    assert.equal(sets.length, LANGS.length);
    for (const [index, one] of sets.entries()) {
      for (const other of sets.slice(index + 1))
        assert.ok([...one].filter((sentence) => other.has(sentence)).length <= 30);
    }
  });

  it('has at least 30 phrases per language, 20 never tuned, and patterns that find the own sentence', () => {
    for (const file of count('more-examples')) {
      assert.ok(file.feature === 'more-examples');
      assert.ok(file.items.length >= 30, file.target);
      assert.ok(file.items.filter((item) => item.tuned !== true).length >= 20, file.target);
      for (const item of file.items) {
        const pattern = new RegExp(item.pattern, 'iu');
        // The prompt gives the meaning in German for English and in English for the others.
        assert.ok(item.meaning[file.target === 'en' ? 'de' : 'en'] !== undefined, item.id);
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
