/** "This browser" in Settings: what it says, what its one button does, and who uses the model when it has come. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createElement } from 'react';

import { createBrowserDownload, type BrowserLoad } from '#app/components/model/browser-download';
import { browserState, readAiBrowser } from '#app/components/settings/ai-browser';
import { BrowserLacks, BrowserRowView } from '#app/components/settings/ai-browser-row';
import { createBrowserModel, type BrowserModel } from '#app/lib/ai/model/adapters/browser';
import type { ModelRef } from '#app/lib/ai/model/port';
import type { Lang } from '#app/lib/lang';
import { setErrorReporter } from '#app/lib/report-error';
import { CHROME } from '../../support/fake-ai-services';
import { createFakeConnections, fakeInfo, fakeView } from '../../support/fake-connections';
import { createFakeLanguageModel, type FakeLanguageModelInput } from '../../support/fake-language-model';
import { buttonsOf, render, textOf } from './render';

const LANGS: readonly Lang[] = ['en', 'es', 'de'];
const DEVICE = { browser: { ...CHROME, langs: LANGS } };

const modelWith = (input: FakeLanguageModelInput): BrowserModel => createBrowserModel(createFakeLanguageModel(input).env);

function row(isHere: boolean, load: BrowserLoad | null = null) {
  const state = browserState({ isHere, load });
  const html = render(createElement(BrowserRowView, { state, device: DEVICE, onGet: () => {} }));
  return { text: textOf(html), buttons: buttonsOf(html), html };
}

describe('the languages of the browser', () => {
  it('are asked of the browser itself, also before its model is there', async () => {
    assert.deepEqual((await readAiBrowser(modelWith({ availability: 'downloadable' }))).langs, LANGS);
    assert.deepEqual((await readAiBrowser(modelWith({ availability: 'unavailable' }))).langs, []);
    const older: Pick<BrowserModel, 'status'> = { status: async (langs) => ({ state: langs.includes('de') ? 'unavailable' : 'ready' }) };
    assert.deepEqual((await readAiBrowser(older)).langs, ['en', 'es']);
  });
});

describe('the row of the browser', () => {
  it('names its languages when the model is here, and has nothing to press', () => {
    const { text, buttons } = row(true);
    assert.equal(text, 'This browser Has a small model built in. It knows English, Spanish and German.');
    assert.deepEqual(buttons, []);
  });

  it('says that a download is large before it offers one', () => {
    const { text, buttons } = row(false);
    assert.match(text, /a download of several gigabytes\. It knows English, Spanish and German\./u);
    assert.deepEqual(buttons, ['Download it']);
  });

  it('shows how far the download is, and offers no second one', () => {
    const { text, buttons, html } = row(false, { state: 'loading', progress: 0.42 });
    assert.match(text, /The browser downloads its model, 42%\./u);
    assert.match(html, /<progress[^>]*value="0\.42"/u);
    assert.deepEqual(buttons, []);
  });

  it('says that a download has stopped, and offers it again', () => {
    const { text, buttons } = row(false, { state: 'failed' });
    assert.match(text, /The download stopped\./u);
    assert.deepEqual(buttons, ['Download it']);
    // The model came all the same, for example through another site.
    assert.doesNotMatch(row(true, { state: 'failed' }).text, /stopped/u);
  });

  it('warns a learner whose language it does not know', () => {
    const lacks = (lang: Lang): string => textOf(render(createElement(BrowserLacks, { device: DEVICE, values: { lang } })));
    assert.equal(lacks('tr'), 'It does not know Turkish, the language that you learn.');
    assert.equal(lacks('de'), '');
  });
});

describe('the download of the browser', () => {
  let reported: string[] = [];
  beforeEach(() => {
    reported = [];
    setErrorReporter((_error, context) => void reported.push(String(context?.operation)));
  });
  afterEach(() => setErrorReporter(null));

  const OTHER: ModelRef = { connectionId: 'other', model: 'm' };

  function open({ tutor = null, isTapped = true }: { tutor?: ModelRef | null; isTapped?: boolean } = {}) {
    const connections = createFakeConnections({
      connections: [fakeView({ provider: 'browser', id: 'browser' })],
      roles: { tutor },
      checks: { browser: { ok: true, models: [fakeInfo('gemini-nano')], account: null } },
    });
    const download = createBrowserDownload({ browserModel: modelWith({ availability: 'downloadable', isTapped }), connections });
    const seen: (BrowserLoad | null)[] = [];
    download.subscribe(() => seen.push(download.read()));
    return { connections, download, seen };
  }

  it('tells its progress, and then that the model is here', async () => {
    const { connections, download, seen } = open();
    await download.start({ langs: LANGS, lang: 'de' });
    assert.deepEqual(seen, [...[0, 0, 0.5, 1].map((progress) => ({ state: 'loading', progress })), null]);
    assert.equal((await connections.list())[0]?.status.state, 'ready');
  });

  it('gives the model to a tutor who has none, and only in a language that it knows', async () => {
    const tutorAfter = async (input: { tutor?: ModelRef; lang: Lang }) => {
      const { connections, download } = open(input);
      await download.start({ langs: LANGS, lang: input.lang });
      return (await connections.roles()).tutor;
    };
    assert.deepEqual(await tutorAfter({ lang: 'de' }), { connectionId: 'browser', model: 'gemini-nano' });
    assert.equal(await tutorAfter({ lang: 'tr' }), null);
    assert.deepEqual(await tutorAfter({ lang: 'de', tutor: OTHER }), OTHER);
  });

  it('says that it has failed, and starts again at the next tap', async () => {
    const { connections, download } = open({ isTapped: false });
    await download.start({ langs: LANGS, lang: 'de' });
    assert.deepEqual(download.read(), { state: 'failed' });
    assert.deepEqual(reported, ['download-browser-model']);
    assert.equal((await connections.roles()).tutor, null);
    const again = download.start({ langs: LANGS, lang: 'de' });
    assert.deepEqual(download.read(), { state: 'loading', progress: 0 });
    await again;
  });

  it('runs once, however often the learner taps', async () => {
    const { connections, download } = open();
    await Promise.all([download.start({ langs: LANGS, lang: 'de' }), download.start({ langs: LANGS, lang: 'de' })]);
    assert.equal(connections.calls.filter(({ name }) => name === 'check').length, 1);
  });
});
