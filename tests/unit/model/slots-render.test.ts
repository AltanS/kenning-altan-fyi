/** The slots on the server, and the inner views with fixed props. There is no DOM library here. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { createRoutesStub } from 'react-router';
import { createInstance } from 'i18next';

import { ModelOfferSlot } from '#app/components/model/model-offer-slot';
import { ModelOfferView } from '#app/components/model/model-offer-view';
import { ModelSettingsSlot } from '#app/components/model/model-settings-slot';
import { ModelSettingsView } from '#app/components/model/model-settings-view';
import type { ModelRow } from '#app/components/model/model-pack';
import enExplain from '#app/locales/en/explain.json';
import enSettings from '#app/locales/en/settings.json';
import enTalk from '#app/locales/en/talk.json';
import enWord from '#app/locales/en/word.json';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  lng: 'en',
  resources: { en: { explain: enExplain, settings: enSettings, talk: enTalk } },
  interpolation: { escapeValue: false },
});

const render = (element: ReactElement) => renderToStaticMarkup(createElement(I18nextProvider, { i18n }, element));

describe('the copy of the slots', () => {
  const folder = join(import.meta.dirname, '../../../app/components/model');
  const copy = new Map([
    ['explain', new Set(Object.keys(enExplain))],
    ['settings', new Set(Object.keys(enSettings))],
    ['talk', new Set(Object.keys(enTalk))],
    ['word', new Set(Object.keys(enWord))],
  ]);

  // i18next shows the bare key when there is no text for it, and the compiler does not know the keys.
  it('has a text for every key that a component names', () => {
    let count = 0;
    for (const name of readdirSync(folder).filter((file) => file.endsWith('.tsx'))) {
      const code = readFileSync(join(folder, name), 'utf8');
      const own = [...code.matchAll(/useTranslation\('(\w+)'\)/g)].map((match) => match[1]);
      for (const [, key] of code.matchAll(/\bt\('([\w:]+)'/g)) {
        const [text, space] = key.split(':').toReversed();
        const spaces = space === undefined ? own : [space];
        assert.ok(
          spaces.some((candidate) => copy.get(candidate)?.has(text)),
          `${name}: ${key}`,
        );
        count += 1;
      }
    }
    assert.ok(count > 30, `${count} keys`);
  });
});

describe('a slot on the server', () => {
  it('draws nothing before it knows that the feature is open', () => {
    const slots = [createElement(ModelOfferSlot), createElement(ModelSettingsSlot)];
    for (const slot of slots) assert.equal(render(slot), '');
  });
});

describe('settings and offer', () => {
  const settings = (row: ModelRow) =>
    render(
      createElement(ModelSettingsView, {
        runtime: 'wllama',
        bytes: 4_220_000_000,
        freeBytes: null,
        row,
        onDownload: () => {},
        onPause: () => {},
        onRemove: () => {},
      }),
    );

  it('names the size, the memory and what the pack is doing', () => {
    const markup = settings({ kind: 'paused', done: 1_000_000_000, total: 4_220_000_000 });
    assert.ok(markup.includes('id="ai"'));
    assert.ok(markup.includes('4.22 GB'));
    assert.ok(markup.includes('7 GB'));
    assert.ok(markup.includes('Paused at 1.00 GB of 4.22 GB'));
    assert.ok(!markup.includes('Your browser reports'));
  });

  it('lets a half download be removed, but not a running one', () => {
    const half = { done: 1_000_000_000, total: 4_220_000_000 };
    assert.ok(settings({ kind: 'paused', ...half }).includes(enExplain.settingsRemove));
    assert.ok(!settings({ kind: 'downloading', ...half }).includes(enExplain.settingsRemove));
  });

  it('offers with the size and a link to the settings', () => {
    const Stub = createRoutesStub([
      { path: '/', Component: () => createElement(ModelOfferView, { size: '4.22 GB', onRefuse: () => {} }) },
    ]);
    const markup = render(createElement(Stub));
    assert.ok(markup.includes('4.22 GB'));
    assert.ok(markup.includes('href="/settings#ai"'));
  });
});
