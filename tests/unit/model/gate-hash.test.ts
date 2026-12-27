import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ASK_TABLE, type AskStyle, type TestResult } from '#app/lib/ai/tutor/ask-table';
import { LANGS } from '#app/lib/lang';
import { ASK_HASHES_FILE, askHashesText } from '../../../scripts/ai-gates/ask-hashes';
import {
  hashOfStyle,
  isCurrent,
  itemsHashOf,
  REPO_HASHES,
  type Hashes,
  type Sources,
} from '../../../scripts/ai-gates/hash';
import { FEATURES, listItemFiles, parseItemFile, type TestedFeature } from '../../../scripts/ai-gates/items';
import { joinedResults, keepResults, readResults } from '../../../scripts/ai-gates/results-file';

const BUILDER = 'app/lib/ai/tutor/moves/corrections.ts';
const HELPER = 'app/lib/ai/tutor/moves/json-answer.ts';
const GUARDS = 'app/lib/ai/lm/guards.ts';
const GUIDED = 'app/lib/ai/tutor/talk/guided.ts';
const PLAIN = 'app/lib/ai/tutor/talk/plain-prompt.ts';

const CODE = new Map<string, string>([
  [
    BUILDER,
    `import { check } from '#app/lib/ai/lm/guards';
import type { Lang } from '#app/lib/lang';
import { curly } from './json-answer';
export interface Asked {
  lang: Lang;
}
const PROMPT = 'Say it in another way.';
const SHORTEST = 3;
export const ask = (text: string) => (check(text) ? [curly(PROMPT), SHORTEST] : []);
`,
  ],
  [HELPER, 'export const curly = (text: string) => text;\n'],
  [GUARDS, 'export const check = (text: string) => text.length > 0;\n'],
  [GUIDED, "export const system = 'Code leads.';\n"],
  [PLAIN, "export const system = 'The model leads.';\n"],
]);

function sources(files: ReadonlyMap<string, string>): Sources {
  return {
    read(path) {
      const code = files.get(path);
      assert.ok(code !== undefined, path);
      return code;
    },
    has: (path) => files.has(path),
  };
}

function changed(path: string, [from, to]: readonly [string, string]): Map<string, string> {
  const code = CODE.get(path) ?? '';
  assert.ok(code.includes(from), from);
  return new Map([...CODE, [path, code.replace(from, to)]]);
}

const STYLE: AskStyle = ASK_TABLE.corrections.small;
const hashOf = (files: ReadonlyMap<string, string>, style = STYLE): string =>
  hashOfStyle({ move: 'corrections', style }, sources(files));

describe('the fingerprint of a way of asking', () => {
  it('stays after a comment, the formatter, another type or another order of the fields', () => {
    const before = hashOf(CODE);
    const same = [
      ['const SHORTEST', '// The limit.\n/** Words. */\nconst SHORTEST'],
      ["'Say it in another way.';", '(\n  "Say it in another way."\n);'],
      ['  lang: Lang;', '  lang: Lang | null;'],
      ['export interface', 'export type A = 1;\nexport interface'],
    ] as const;
    for (const change of same) assert.equal(hashOf(changed(BUILDER, change)), before, change[1]);
    const { guards, offered, ...rest } = STYLE;
    assert.equal(hashOf(CODE, { ...rest, offered, guards }), before);
  });

  it('is another one after a change of the prompt, of what it takes from another builder, or of the row', () => {
    const before = hashOf(CODE);
    assert.notEqual(hashOf(changed(BUILDER, ['in another way', 'better'])), before);
    assert.notEqual(hashOf(changed(BUILDER, ['SHORTEST = 3', 'SHORTEST = 4'])), before);
    assert.notEqual(hashOf(changed(HELPER, ['=> text', '=> text.trim()'])), before);
    assert.notEqual(hashOf(CODE, { ...STYLE, temperature: STYLE.temperature + 0.1 }), before);
    assert.notEqual(hashOf(CODE, { ...STYLE, guards: STYLE.guards.slice(1) }), before);
  });

  it('knows a guard by its name in the row, so a repaired guard makes no run old', () => {
    assert.equal(hashOf(changed(GUARDS, ['> 0', '> 1'])), hashOf(CODE));
  });

  it('is of the way that the row of a talk names, and of no other', () => {
    const talk = (files: ReadonlyMap<string, string>, way: 'guided' | 'plain') =>
      hashOfStyle({ move: 'talk-scene', style: { ...ASK_TABLE['talk-scene'].small, way } }, sources(files));
    const other = changed(PLAIN, ['The model leads.', 'You lead.']);
    assert.equal(talk(other, 'guided'), talk(CODE, 'guided'));
    assert.notEqual(talk(other, 'plain'), talk(CODE, 'plain'));
  });

  it('is refused for a file that is not there', () => {
    assert.throws(() => hashOf(new Map([...CODE].filter(([path]) => path !== HELPER))), /no such file/);
    assert.throws(() => hashOf(new Map([[BUILDER, 'const = 1;']])), /does not parse/);
  });
});

const hashes = (prompt: string, items: string): Hashes => ({ prompt: () => prompt, items: () => itemsHashOf(items) });

describe('a line of a run', () => {
  const ITEMS = '{"feature":"translate","items":[{"id":"a","text":"Hallo"}]}';
  const made = { feature: 'translate', target: 'de', promptHash: 'p', itemsHash: itemsHashOf(ITEMS) } as const;

  it('counts for the same way of asking and the same items, in whatever order their fields stand', () => {
    assert.equal(isCurrent(made, hashes('p', ITEMS)), true);
    assert.equal(
      isCurrent(made, hashes('p', '{ "items": [ { "text": "Hallo", "id": "a" } ], "feature": "translate" }')),
      true,
    );
    assert.equal(isCurrent(made, hashes('q', ITEMS)), false);
    assert.equal(isCurrent(made, hashes('p', ITEMS.replace('Hallo', 'Hallo!'))), false);
  });
});

const TODAY = REPO_HASHES.prompt('translate');
const result = (over: Partial<TestResult> = {}): TestResult => ({
  family: 'gemma-4-e4b',
  modelId: 'gemma-4-E4B-it-web@3904d826',
  via: 'device',
  move: 'second-translation',
  lang: 'tr',
  source: 'de',
  samples: 60,
  wrong: 1,
  misfit: 2,
  askHash: TODAY,
  itemsHash: itemsHashOf('{}'),
  judges: ['a', 'b'],
  readBy: '',
  readAt: '',
  ...over,
});

describe('the file of results', () => {
  it('takes a new result in place of the old one of the same run, and keeps the other runs', () => {
    const joined = joinedResults({
      before: [result({ wrong: 9 }), result({ source: 'en' }), result({ modelId: 'gemma4:e4b', via: 'ollama' })],
      made: [result()],
      hashes: new Set([TODAY]),
    });
    assert.deepEqual(joined.map(({ modelId, source, wrong }) => [modelId, source, wrong]).toSorted(), [
      ['gemma-4-E4B-it-web@3904d826', 'de', 1],
      ['gemma-4-E4B-it-web@3904d826', 'en', 1],
      ['gemma4:e4b', 'de', 1],
    ]);
  });

  it('drops what no way of asking of today has made', () => {
    assert.deepEqual(
      joinedResults({ before: [result({ askHash: 'f'.repeat(64) })], made: [], hashes: new Set([TODAY]) }),
      [],
    );
  });

  it('is written so that it can be read again, and refuses a count that cannot be', () => {
    const folder = mkdtempSync(join(tmpdir(), 'kenning-results-'));
    const path = join(folder, 'results.json');
    try {
      assert.deepEqual(readResults(path), []);
      keepResults([result()], path);
      assert.deepEqual(readResults(path), [result()]);
      assert.throws(() => keepResults([result({ wrong: 59 })], path), /more faults than samples/);
      assert.deepEqual(readResults(path), [result()]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

const json = (items: string) => `{"feature":"translate","target":"de","seen":true,"items":[${items}]}`;

describe('the committed files', () => {
  it('have a hash for each feature', () => {
    for (const feature of FEATURES) assert.match(REPO_HASHES.prompt(feature), /^[0-9a-f]{64}$/, feature);
  });

  it('have the fingerprints of the code of today', () => {
    const why =
      'A row of the ask table or a prompt has changed. Run "node --import tsx scripts/ai-gates/ask-hashes.ts", then look which results still count.';
    assert.equal(readFileSync(ASK_HASHES_FILE, 'utf8'), askHashesText(), why);
  });

  const files = listItemFiles({});
  const count = (feature: TestedFeature) => files.filter((file) => file.feature === feature);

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
    assert.equal(count('more-examples').length, LANGS.length);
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
