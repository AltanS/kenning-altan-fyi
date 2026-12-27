/**
 * A button says what it does, or what it is busy with. That is a label and no sentence, so it has no full stop.
 * Three dots are a different sign and stay.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

import { CATALOGS, type Catalog } from '#app/i18n/catalogs';
import { keyUses } from './locale-key-uses';

const APP = fileURLToPath(new URL('../../app/', import.meta.url));

/** The buttons of the app, and the texts that `ConfirmAction` puts on its own. */
const BUTTONS = [/<(Button|TextButton|AlertDialogAction|AlertDialogCancel)\b[\s\S]*?<\/\1>/g, /\b(?:confirm|confirmPending|cancel)Text=\{(.*)\}/g];
/** What a tap does is no label. */
const HANDLER = /\bon[A-Z]\w*=\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}/g;
const FULL_STOP = /[^.]\.$/;

function textsOf(catalog: Catalog, key: string): string[] {
  const [name = '', ...rest] = key.split('.');
  return ['', '_one', '_other'].flatMap((ending) => {
    const value = catalog[rest.length === 0 ? name + ending : name];
    if (value instanceof Object) return textsOf(value, rest.join('.') + ending);
    return value === undefined ? [] : [value];
  });
}

interface Label {
  file: string;
  key: string;
}

/** Every key that a button of this file shows, with its namespace. */
function labelsOf(file: string, source: string): Label[] {
  const { namespaces } = keyUses(file, source);
  const places = [...new Set(['common', ...namespaces])];
  const buttons = BUTTONS.flatMap((button) => [...source.matchAll(button)].map(([text]) => text.replaceAll(HANDLER, '')));
  const keys = buttons.flatMap((button) => [...button.matchAll(/\bt\w*\([^()']*'([\w:.-]+)'(?: : '([\w:.-]+)')?/g)].flatMap(([, one, other]) => [one, other]));
  return keys.flatMap((key) => {
    if (key === undefined) return [];
    return key.includes(':') ? [{ file, key }] : places.map((place) => ({ file, key: `${place}:${key}` }));
  });
}

const LABELS = readdirSync(APP, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.tsx'))
  .flatMap((file) => labelsOf(file, readFileSync(join(APP, file), 'utf8')));

describe('the text on a button', () => {
  for (const language of ['en', 'de'] as const) {
    it(`has no full stop: ${language}`, () => {
      const catalogs = new Map(Object.entries(CATALOGS[language]));
      const found = LABELS.flatMap(({ file, key }) => {
        const [namespace = '', name = ''] = key.split(':');
        const catalog = catalogs.get(namespace);
        return catalog === undefined ? [] : textsOf(catalog, name).map((text) => ({ file, key, text }));
      });
      assert.ok(found.length > 150, `the search finds only ${found.length} labels`);
      assert.deepEqual(found.filter(({ text }) => FULL_STOP.test(text)).map(({ file, key, text }) => `${file}: ${key} "${text}"`), []);
    });
  }
});
