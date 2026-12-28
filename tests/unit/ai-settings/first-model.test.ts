/** "Who should answer your questions?" on each kind of device, and what stands on the page before anything is known. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';

import { createFirstModelSheet } from '#app/components/model/first-model-sheet';
import { waitingQuestion } from '#app/components/model/waiting-question';
import { deviceRows } from '#app/components/settings/ai-device-model';
import { FirstWays, type FirstWaysProps } from '#app/components/settings/ai-first';
import { firstWays } from '#app/components/settings/ai-first-ways';
import { AiSection, isNothingHere, Nothing } from '#app/components/settings/ai-section';
import type { AiDevice } from '#app/components/settings/use-ai-device';
import type { AiState } from '#app/components/settings/use-ai-state';
import { isForTutor, MISTRAL_KEY } from '#app/components/settings/use-steps';
import type { Capability } from '#app/lib/ai/contracts';
import { DEVICE_MODELS, offersFor } from '#app/lib/ai/lm/device-models';
import type { ConnectionState, ConnectionView, Roles } from '#app/lib/ai/model/port';
import { CHROME, createFakeAiServices, FAKE_DEVICES, fakeInfoOf } from '../../support/fake-ai-services';
import { fakeInfo, fakeView, NO_ROLES } from '../../support/fake-connections';
import { buttonsOf, render, textOf } from './render';

const LISTED = new Set(DEVICE_MODELS.map(({ packId }) => packId));

interface Learner {
  capability: Capability;
  connections?: ConnectionView[];
  roles?: Roles;
}

function sheet({ capability, connections = [], roles = NO_ROLES }: Learner, more: Partial<FirstWaysProps> = {}) {
  const rows = deviceRows({ offers: offersFor(capability), listed: LISTED, states: new Map(), failed: [], arriving: null });
  const ways = firstWays({ connections, roles }, { rows });
  const nothing = { onUse: () => {}, onDownload: () => {}, onSignIn: () => {}, onMistral: () => {}, onOwn: () => {}, onClose: () => {} };
  const html = render(createElement(FirstWays, { ways, haveInfo: null, lang: 'tr', infoOf: fakeInfoOf, isLeaving: false, hasQuestion: true, ...nothing, ...more }));
  return { ways: ways.map(({ kind }) => kind), text: textOf(html), buttons: buttonsOf(html) };
}

describe('the first model', () => {
  it('is a download on a computer, with what our test found', () => {
    const { ways, text, buttons } = sheet({ capability: FAKE_DEVICES.computer });
    assert.deepEqual(ways, ['device', 'account', 'own']);
    assert.match(text, /Free\. One download of 3\.4 GB\. Nothing you write leaves this device\./u);
    assert.match(text, /of 100 lines in our test, 5 had a mistake and 34 sounded odd/u);
    assert.deepEqual([buttons[0], buttons[1], buttons.at(-1)], ['Download 3.4 GB', 'Sign in at OpenRouter', 'Not now']);
    assert.match(text, /Your question stays on the page\./u);
  });

  it('is an account on a phone, because no file is tested there', () => {
    for (const capability of [FAKE_DEVICES.phone, FAKE_DEVICES.oldPhone]) {
      const { ways, buttons } = sheet({ capability });
      assert.deepEqual(ways, ['account', 'own']);
      assert.equal(buttons[0], 'Sign in at OpenRouter');
    }
  });

  it('is one tap for a learner who makes courses already', () => {
    const connection = fakeView({ provider: 'openrouter', status: { state: 'ready', account: null, isKeyKept: true, models: 1 } });
    const roles = { ...NO_ROLES, advanced: { connectionId: connection.id, model: 'anthropic/claude-sonnet-5.6' } };
    const learner = { capability: FAKE_DEVICES.computer, connections: [connection], roles };
    const known = sheet(learner, { haveInfo: fakeInfo('anthropic/claude-sonnet-5.6', { price: { prompt: 3e-6, completion: 1.5e-5 }, priceFrom: 'provider' }) });
    assert.deepEqual(known.ways, ['have', 'device', 'own']);
    assert.equal(known.buttons[0], 'Use it');
    assert.match(known.text, /Claude Sonnet 5\.6.*\$0\.71/u);
    // The price is not known yet, so the sentence has none.
    assert.doesNotMatch(sheet({ ...learner, capability: FAKE_DEVICES.oldPhone }).text, /\$/u);
  });

  it('is no tap away when the account has lost its key', () => {
    const lost: ConnectionState[] = [{ state: 'needs-key' }, { state: 'problem', problem: 'key-rejected' }];
    for (const status of lost) {
      const connection = fakeView({ provider: 'openrouter', status });
      const roles = { ...NO_ROLES, advanced: { connectionId: connection.id, model: 'anthropic/claude-sonnet-5.6' } };
      assert.deepEqual(sheet({ capability: FAKE_DEVICES.phone, connections: [connection], roles }).ways, ['account', 'own']);
    }
  });

  it('is an account at OpenRouter or at Mistral, and neither needs one at Kenning', () => {
    const { text, buttons } = sheet({ capability: FAKE_DEVICES.phone });
    assert.deepEqual(buttons.slice(0, 2), ['Sign in at OpenRouter', 'Connect Mistral']);
    assert.match(text, /Works without a Kenning account\./u);
  });

  it('is no second account for a learner who has one of the two', () => {
    for (const provider of ['openrouter', 'mistral'] as const) {
      const connection = fakeView({ provider, status: { state: 'ready', account: null, isKeyKept: true, models: 1 } });
      assert.deepEqual(sheet({ capability: FAKE_DEVICES.phone, connections: [connection] }).ways, ['own']);
    }
  });

  it('does not speak of a question in Settings', () => {
    assert.doesNotMatch(sheet({ capability: FAKE_DEVICES.computer }, { hasQuestion: false }).text, /Your question/u);
  });
});

const isEmpty = ({ connections = [], roles = NO_ROLES }: Partial<AiState>) => isNothingHere({ state: { connections, roles }, device: { rows: [] } });

describe('the section of a learner who has done nothing yet', () => {
  const browser = fakeView({ provider: 'browser' });

  it('shows the ways to a model, also where the browser brings one', () => {
    assert.equal(isEmpty({ connections: [browser] }), true);
  });

  it('shows the roles as soon as one of them uses that model, or a connection is made', () => {
    assert.equal(isEmpty({ connections: [browser], roles: { ...NO_ROLES, tutor: { connectionId: browser.id, model: 'm' } } }), false);
    assert.equal(isEmpty({ connections: [fakeView({ provider: 'mistral' })] }), false);
  });
});

describe('the card of a learner who has done nothing yet', () => {
  const device: AiDevice = { isPhone: false, browser: CHROME, offers: [], rows: [], refresh: async () => undefined };
  const card = (language: 'en' | 'de'): string =>
    render(createElement(Nothing, { ai: createFakeAiServices(), device, steps: { open: () => undefined }, isLeaving: false, onSignIn: () => undefined }), language);

  it('has both accounts one tap away, and every other way behind a quiet button', () => {
    const html = card('en');
    assert.deepEqual(buttonsOf(html), ['Sign in at OpenRouter', 'Connect Mistral', 'More options (local device model, Ollama, or other keys)']);
    assert.match(textOf(html), /Works without a Kenning account\. Your key stays in this browser and talks directly to the provider\./u);
  });

  it('begins with Mistral in German', () => {
    const html = card('de');
    assert.deepEqual(buttonsOf(html).slice(0, 2), ['Mistral verbinden', 'Bei OpenRouter anmelden']);
    assert.match(textOf(html), /Funktioniert ohne Kenning-Konto\./u);
  });

  it('is there for a tutor, because it says that the model answers questions', () => {
    assert.equal(isForTutor([{ at: 'first' }, MISTRAL_KEY]), true);
    assert.equal(isForTutor([{ at: 'ways' }, MISTRAL_KEY]), false);
  });
});

describe('before the device has answered', () => {
  it('the section has its heading and its address, and claims nothing yet', () => {
    const html = render(createElement(AiSection, { ai: null }));
    assert.match(html, /id="ai"/u);
    assert.equal(textOf(html), 'AI');
  });

  it('a sheet that nobody has opened asks for nothing', () => {
    const FirstModelSheet = createFirstModelSheet(createFakeAiServices());
    assert.equal(render(createElement(FirstModelSheet, { isOpen: false, onClose: () => {} })), '');
  });

  it('the text of the learner is given out one time', () => {
    waitingQuestion.keep('Why?');
    assert.deepEqual([waitingQuestion.read(), waitingQuestion.take(), waitingQuestion.take()], ['Why?', 'Why?', null]);
  });
});
