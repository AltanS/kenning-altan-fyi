/**
 * The copy and the code belong together: a key that the code asks for is in both
 * languages, and a key that nothing asks for is not shipped to every reader.
 *
 * The keys are not typed, so without this a wrong one is a raw key on the page.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { CATALOGS, NAMESPACES, type Catalog } from '#app/i18n/catalogs';
import { keyUses, type KeyUses } from './locale-key-uses';

const APP = fileURLToPath(new URL('../../app/', import.meta.url));

/**
 * The starts of the keys that are built from an id, such as "word:pos." and "noun". Nothing under
 * them counts as unused, so keep them few and as long as possible. A plain key needs no line here.
 */
const BUILT_KEYS = [
  ...['theme.', 'explain.register.', 'account.passwordStrength.'].map((start) => `common:${start}`),
  ...['model.why.', 'storage.kept.', 'storage.answer.', 'test.failed.', 'translator.', 'pack.', 'reason.'].map(
    (start) => `check:${start}`,
  ),
  ...['pos.', 'slot.', 'tense.'].map((start) => `word:${start}`),
  ...['firstSession.', 'why.', 'day.', 'reason.', 'topic.'].map((start) => `practice:${start}`),
  ...['nudge.', 'grade.', 'slot.', 'tense.'].map((start) => `session:${start}`),
  ...['failed.', 'size.'].map((start) => `settings:${start}`),
  'legal:sources.',
];

/** A size is a number and one of two units, "common.mb" or "common.gb". The unit is a plain key of its own. */
const WHOLE_KEYS = 'common:';

const PLURAL = /_(?:one|other)$/;

function keysOf(catalog: Catalog, start: string): string[] {
  return Object.entries(catalog).flatMap(([name, value]) =>
    value instanceof Object ? keysOf(value, `${start}${name}.`) : [`${start}${name}`],
  );
}

const keysIn = (language: 'en' | 'de'): string[] =>
  NAMESPACES.flatMap((namespace) => keysOf(CATALOGS[language][namespace], `${namespace}:`));

/** The key without its plural ending, as the code writes it. */
const written = (key: string): string => key.replace(PLURAL, '');

const FILES = readdirSync(APP, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/.test(file) && !file.includes('+types'))
  .map((file) => ({ file, uses: keyUses(file, readFileSync(join(APP, file), 'utf8')) }));

/** A text can be a key of "common" in every file. A table of keys without a translator does not say whose they are. */
const namespacesOf = ({ namespaces }: KeyUses): Iterable<string> =>
  namespaces.size === 0 ? NAMESPACES : ['common', ...namespaces];

const placesOf = (key: string, namespaces: Iterable<string>): string[] =>
  key.includes(':') ? [key] : [...namespaces].map((namespace) => `${namespace}:${key}`);

describe('the keys of the copy', () => {
  for (const language of ['en', 'de'] as const) {
    it(`has a text for every key that the code asks for: ${language}`, () => {
      const known = new Set(keysIn(language).flatMap((key) => [key, written(key)]));
      const asked = FILES.flatMap(({ file, uses }) => uses.asked.map(({ key, namespaces }) => ({ file, key, namespaces })));
      assert.ok(asked.length > 500, 'the search finds almost no use of a key');
      const missing = asked
        .filter(({ key, namespaces }) => !placesOf(key, namespaces).some((place) => known.has(place)))
        .map(({ file, key }) => `${file}: ${key}`);
      assert.deepEqual(missing, []);
    });
  }

  it('has no key that nothing asks for', () => {
    const used = new Set(FILES.flatMap(({ uses }) => [...uses.texts].flatMap((text) => placesOf(text, namespacesOf(uses)))));
    const unused = keysIn('en').filter(
      (key) => !used.has(key) && !used.has(written(key)) && !BUILT_KEYS.some((start) => key.startsWith(start)),
    );
    assert.deepEqual(unused, []);
  });

  it('builds a key only behind a start from the list, and uses every start', () => {
    const built = new Set(FILES.flatMap(({ uses }) => uses.built));
    const allowed = (start: string): boolean => start === WHOLE_KEYS || BUILT_KEYS.some((one) => start.startsWith(one));
    assert.deepEqual([...built].filter((start) => !allowed(start)), []);

    const templates = new Set(FILES.flatMap(({ uses }) => Array.from(uses.templates)));
    const isUsed = (start: string): boolean => built.has(start) || templates.has(start.slice(start.indexOf(':') + 1));
    assert.deepEqual(BUILT_KEYS.filter((start) => !isUsed(start)), []);
  });
});

describe('the search for keys', () => {
  it('knows the namespace of each part, and both sides of a condition', () => {
    const source = [
      "function One() { const { t } = useTranslation('word'); return t(isOut ? 'takeIn' : 'leaveOut'); }",
      "function Two() { const { t: tCheck } = useTranslation('check'); return tCheck(`pack.${state}`); }",
      "function three(t: TFunction<'talk'>) { return t('goal'); } // t('comment')",
      "const title = documentTitle(language, 'nav.practice');",
    ].join('\n');
    const { asked, built } = keyUses('sample.tsx', source);
    assert.deepEqual(asked, [
      { key: 'takeIn', namespaces: ['word'] },
      { key: 'leaveOut', namespaces: ['word'] },
      { key: 'goal', namespaces: ['talk'] },
      { key: 'nav.practice', namespaces: ['common'] },
    ]);
    assert.deepEqual(built, ['check:pack.']);
  });
});
