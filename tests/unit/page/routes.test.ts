/**
 * What a reader types on the translate page starts no request.
 *
 * Three things hold it. The two routes have no server half. Nothing they can reach opens a connection, except the
 * files named below, and none of those is ever handed a text. And a whole lookup, run here with a marker as its
 * text, leaves the marker in no request, no report and no log line.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createTranslateRun } from '#app/lib/page/translate-run';
import { setErrorReporter } from '#app/lib/report-error';
import { fakeServices, MONDAY, pageStore, restOf, type EngineScript } from './fixtures';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const ROUTES = ['app/routes/translate.tsx', 'app/routes/history.tsx'];

/**
 * They fetch files of our own server: a pack, its parts, and the list of packs. The address of a file comes from
 * the list and never from a reader.
 */
const PACK_FILES = new Set([
  'app/lib/packs/browser.ts',
  'app/lib/packs/client.ts',
  'app/lib/packs/packs.worker.ts',
  'app/lib/packs/ports.ts',
  'app/lib/packs/read.ts',
  'app/lib/packs/transfer.ts',
]);

const CONNECTS =
  /\bfetch\(|\bsendBeacon\b|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\buseFetcher\b|\buseSubmit\b|<Form\b/;

/**
 * A cookie travels with every request. The language of the interface and the two languages of the old search bar
 * are language codes, and the third file only takes an old cookie away.
 */
const COOKIE_FILES = [
  'app/i18n/language-prefs.ts',
  'app/lib/dictionary/device-dictionary-cookie.ts',
  'app/lib/dictionary/language-pair.ts',
];

const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

function withoutComments(source: string): string {
  return source.replaceAll(/\/\*[\s\S]*?\*\//g, '').replaceAll(/^\s*\/\/.*$/gm, '');
}

/** The files a file loads: static and dynamic imports and workers. An `import type` loads nothing. */
function loadedBy(path: string): string[] {
  const code = withoutComments(read(path)).replaceAll(/import type [\s\S]*?from '[^']+';/g, '');
  const names = [...code.matchAll(/(?:from |import |import\(|new URL\()'([^']+)'/g)].map((match) => match[1] ?? '');
  return names.flatMap((name) => {
    if (!name.startsWith('.') && !name.startsWith('#app/')) return [];
    const base =
      name.startsWith('#app/') ?
        join('app', name.slice('#app/'.length))
      : relative(ROOT, join(ROOT, dirname(path), name));
    const file = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')].find(
      (candidate) => /\.tsx?$/.test(candidate) && existsSync(join(ROOT, candidate)),
    );
    return file === undefined ? [] : [file];
  });
}

function reachable(starts: readonly string[]): Set<string> {
  const found = new Set(starts);
  for (const path of found) for (const next of loadedBy(path)) found.add(next);
  return found;
}

describe('the routes of the page', () => {
  for (const route of ROUTES) {
    it(`${route} has no loader and no action`, () => {
      assert.doesNotMatch(withoutComments(read(route)), /\b(?:loader|action|clientLoader|clientAction)\b/);
    });
  }

  it('reach no module that opens a connection, except those that fetch a pack', () => {
    const files = [...reachable(ROUTES)];
    assert.ok(files.length > 100, `found only ${files.length} files, so this case proves nothing`);
    assert.ok(files.includes('app/lib/ai/translate/bergamot.ts'), 'the walk must reach the engines');
    const connecting = files
      .filter((path) => CONNECTS.test(withoutComments(read(path))))
      .filter((path) => !PACK_FILES.has(path));
    assert.deepEqual(connecting, []);
  });

  it('reach no module that writes a cookie, except those for a language code', () => {
    const files = [...reachable(ROUTES)].filter((path) => /\bdocument\.cookie\s*=/.test(withoutComments(read(path))));
    assert.deepEqual(files.toSorted(), COOKIE_FILES);
  });

  it('reach no module of the server', () => {
    const server = [...reachable(ROUTES)].filter(
      (path) => /\.server\.tsx?$/.test(path) || path.startsWith('app/models/'),
    );
    assert.deepEqual(server, []);
  });
});

describe('a lookup with a marker as its text', () => {
  const MARKER = 'zqxmarker';
  const real = { fetch: globalThis.fetch, log: console.log, error: console.error, warn: console.warn };
  const heard: string[] = [];

  before(() => {
    const listen = (...values: string[]): void => void heard.push(values.map(String).join(' '));
    globalThis.fetch = async (input, init) => {
      heard.push(`${input instanceof Request ? input.url : String(input)} ${JSON.stringify(init ?? {})}`);
      return new Response(null, { status: 503 });
    };
    Object.assign(console, { log: listen, error: listen, warn: listen });
    setErrorReporter((cause, context) => heard.push(`${String(cause)} ${JSON.stringify(context)}`));
  });
  after(() => {
    globalThis.fetch = real.fetch;
    Object.assign(console, { log: real.log, error: real.error, warn: real.warn });
    setErrorReporter(null);
  });

  it('is on the page of the reader and nowhere else, also when the engine breaks', async () => {
    const store = pageStore({ now: MONDAY });
    const script: EngineScript = { status: { state: 'ready' }, translate: () => new Error('the engine is broken') };
    const { translator, lookUp, lexicon } = fakeServices({ script });
    const run = createTranslateRun({
      store,
      translator,
      lookUp,
      lexicon,
      ui: 'en',
      now: () => MONDAY,
      isOnline: () => true,
      wait: async () => undefined,
    });
    const sentence = {
      text: `Where is the ${MARKER}?`,
      from: 'en',
      to: 'tr',
      kind: 'sentence',
      written: null,
      needsEngine: true,
    } as const;
    run.submit(sentence, { state: 'ready' });
    assert.equal((await restOf(run)).step, 'stopped');
    assert.equal(heard.length, 1, 'the failure is reported once');

    script.translate = () => ({ text: 'answer' });
    run.submit(sentence, { state: 'ready' });
    assert.equal((await restOf(run)).step, 'sentence');
    assert.equal((await store.rows.history.list())[0]?.query, sentence.text);
    assert.deepEqual(
      heard.filter((line) => line.includes(MARKER)),
      [],
    );
  });
});
