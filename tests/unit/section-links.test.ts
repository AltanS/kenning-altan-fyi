/** Every link into a section of Settings names one that is there, or the reader ends at the top without a word. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

import { sectionIdOf } from '#app/hooks/use-section-link';

const APP = fileURLToPath(new URL('../../app/', import.meta.url));

function sources(): string[] {
  return readdirSync(APP, { recursive: true, encoding: 'utf8' })
    .filter((path) => /\.tsx?$/.test(path))
    .map((path) => readFileSync(join(APP, path), 'utf8'));
}

function found(pattern: RegExp): string[] {
  return [...new Set(sources().flatMap((source) => [...source.matchAll(pattern)].map(([, name = '']) => name)))].toSorted();
}

it('every link into Settings leads to a section', () => {
  const links = found(/\/settings#([\w-]+)/g).map((name) => sectionIdOf('#' + name) ?? '');
  const sections = found(/<SettingsSection id="([\w-]+)"/g);
  assert.ok(links.includes('data') && links.includes('ai'), links.join(', '));
  assert.deepEqual(links.filter((id) => !sections.includes(id)), []);
});

it('an old name of a section still leads there', () => {
  assert.equal(sectionIdOf('#model'), 'ai');
  assert.equal(sectionIdOf('#data'), 'data');
  assert.equal(sectionIdOf(''), null);
});
