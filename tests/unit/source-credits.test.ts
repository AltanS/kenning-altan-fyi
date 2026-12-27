/**
 * The page with the sources names everything that ships.
 *
 * The list is written by hand, so a new pack or a new font would be missing on it
 * and nobody would see that. Here the list is compared with the files that make
 * the packs and load the fonts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { z } from 'zod';

import { DEVICE_MODELS } from '#app/lib/ai/lm/device-models';
import { WIKDICT_LICENCE, WIKDICT_SOURCE_NAME } from '#app/lib/local-dictionary/device-dictionary-store';
import { SOURCE_CREDITS, type SourceCredit } from '#app/lib/source-credits';
import de from '#app/locales/de/legal.json';
import en from '#app/locales/en/legal.json';

const read = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

function sourceOf(id: SourceCredit['id']): SourceCredit {
  const source = SOURCE_CREDITS.find((candidate) => candidate.id === id);
  assert.ok(source, `no source "${id}"`);
  return source;
}

const licenceNames = (id: SourceCredit['id']): string[] => sourceOf(id).licences.map(({ name }) => name);

const pinsSchema = z.object({
  packs: z.array(
    z.object({ id: z.string(), licence: z.string(), attribution: z.string(), files: z.array(z.object({ origin: z.string() })) }),
  ),
});

const pins = () => pinsSchema.parse(JSON.parse(read('scripts/packs/pins.json'))).packs;

function packOf(id: string): ReturnType<typeof pins>[number] {
  const pack = pins().find((candidate) => candidate.id === id);
  assert.ok(pack, `no pack "${id}"`);
  return pack;
}

const repositoryOf = (origin: string): string => origin.split('/resolve/')[0] ?? '';

describe('the sources page', () => {
  it('names the engine and the models as their packs do', () => {
    const translators = pins().filter(({ attribution }) => attribution.startsWith('Mozilla'));

    assert.ok(translators.length > 1);
    assert.deepEqual(new Set(translators.map(({ attribution }) => attribution)), new Set(sourceOf('translator').credits));
    assert.deepEqual([...new Set(translators.map(({ licence }) => licence))], licenceNames('translator'));
  });

  it('names our own texts and Tatoeba as the content packs do', () => {
    const build = read('scripts/content/pack/build.ts');
    const own = /OWN_LICENCE = \{ licence: '([^']+)', attribution: '([^']+)' \}/.exec(build);
    const bank = /BANK_LICENCE = \{ licence: '([^']+)', attribution: '([^']+)' \}/.exec(build);

    assert.deepEqual([own?.[1], own?.[2]], [licenceNames('content')[0], sourceOf('content').credits[0]]);
    assert.equal(bank?.[1], licenceNames('sentences')[0]);
    assert.match(bank?.[2] ?? '', /Tatoeba.*CC0 1\.0/);
    assert.ok(licenceNames('sentences').includes('CC0 1.0'));
  });

  it('names every font that the app loads', () => {
    const packages = [...read('app/root.tsx').matchAll(/^import '@fontsource-variable\/([\w-]+)'/gm)].map((match) => match[1] ?? '');
    const files = [...read('app/app.css').matchAll(/url\('\/fonts\/([\w-]+)-latin-var\.woff2'\)/g)].map((match) => match[1] ?? '');
    const loaded = [...packages, ...files].map((name) => name.replaceAll('-', ' '));
    const named = sourceOf('fonts').credits.map((credit) => (credit.split(',')[0] ?? '').toLowerCase());

    assert.deepEqual(loaded.toSorted(), named.toSorted());
  });

  it('names the list of model prices with its notice', () => {
    const { source, notice } = z.object({ source: z.string(), notice: z.string() }).parse(JSON.parse(read('app/lib/ai/model/prices.json')));
    const { websites, credits } = sourceOf('modelPrices');

    assert.ok(source.startsWith(websites[0] ?? '-'));
    assert.ok(notice.startsWith(licenceNames('modelPrices')[0] ?? '-'));
    assert.ok(notice.includes((credits[0] ?? '-').split(', ')[1] ?? '-'));
  });

  it('names the dictionary file that a reader could add in the old app', () => {
    assert.ok(sourceOf('oldApp').credits.some((credit) => credit.includes(WIKDICT_SOURCE_NAME)));
    assert.ok(licenceNames('oldApp').includes(WIKDICT_LICENCE));
  });

  it('says in both languages that no person checked our texts', () => {
    assert.match(en.sources.content.body, /AI models.*no person/);
    assert.match(de.sources.content.body, /KI-Modelle.*kein Mensch/);
  });

  it('names every model that a reader can have on the device, and none that waits', () => {
    const packs = DEVICE_MODELS.filter(({ standing }) => standing !== 'waiting').map(({ packId }) => packOf(packId));
    const { credits, websites } = sourceOf('deviceModel');

    assert.ok(packs.length > 0);
    assert.deepEqual(packs.map(({ attribution }) => attribution).toSorted(), [...credits].toSorted());
    assert.deepEqual([...new Set(packs.map(({ licence }) => licence))], licenceNames('deviceModel'));
    assert.deepEqual(new Set(packs.flatMap(({ files }) => files.map(({ origin }) => repositoryOf(origin)))), new Set(websites));
  });

  it('names every engine that such a model needs, with its version', () => {
    const engines = new Set(DEVICE_MODELS.map(({ enginePackId }) => enginePackId));
    assert.deepEqual(engines, new Set(['engine-litert', 'engine-wllama']));

    assert.deepEqual([packOf('engine-litert').attribution], sourceOf('litert').credits);
    assert.deepEqual([packOf('engine-litert').licence], licenceNames('litert'));

    const [wllama, llamaCpp] = sourceOf('wllama').credits;
    const [name = '-', notice = '-'] = (wllama ?? '').split(', ');
    assert.ok(packOf('engine-wllama').attribution.startsWith(name));
    assert.ok(read('node_modules/@wllama/wllama/LICENCE').includes(notice));
    assert.match(llamaCpp ?? '', /^llama\.cpp, Copyright \(c\) [\d-]+ The ggml authors$/);
    assert.deepEqual([packOf('engine-wllama').licence], licenceNames('wllama'));
  });

  it('has its text in both languages', () => {
    for (const { id } of SOURCE_CREDITS) {
      for (const { sources } of [en, de]) assert.ok(sources[id].title !== '' && sources[id].body !== '', id);
    }
  });
});
