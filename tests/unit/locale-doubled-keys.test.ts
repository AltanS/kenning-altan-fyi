/**
 * JSON keeps the last of two blocks with the same name and says nothing. Git makes such a pair when two branches add a
 * block of the same name in different places, and the sentences of the first block are gone.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const LOCALES = 'app/locales';

/** Every key of a file with its path, once for each time that it is written. The files are pretty-printed: one key a line. */
function writtenPaths(text: string): string[] {
  const open: string[] = [];
  const paths: string[] = [];
  for (const line of text.split('\n')) {
    const [, indent = '', key] = /^( *)"((?:[^"\\]|\\.)*)":/.exec(line) ?? [];
    if (key === undefined) continue;
    open.length = indent.length / 2 - 1;
    open.push(key);
    paths.push(open.join('.'));
  }
  return paths;
}

for (const lang of readdirSync(LOCALES)) {
  for (const file of readdirSync(join(LOCALES, lang))) {
    test(`${lang}/${file} writes no key twice`, () => {
      const paths = writtenPaths(readFileSync(join(LOCALES, lang, file), 'utf8'));
      assert.ok(paths.length > 0);
      assert.deepEqual(paths.filter((path, index) => paths.indexOf(path) !== index), []);
    });
  }
}
