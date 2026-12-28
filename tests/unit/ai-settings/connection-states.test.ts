/** Every state of a connection: its sentence, its buttons, and that no key ever stands in the page. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';

import { AddKey, type AddKeyProps } from '#app/components/settings/ai-add-key';
import { AddAddress } from '#app/components/settings/ai-add-address';
import { connectWithKey } from '#app/components/settings/ai-connect';
import { ConnectionRowView, runTest, type ConnectionRowViewProps } from '#app/components/settings/ai-connection-row';
import { disconnectWords, rolesOf } from '#app/components/settings/ai-disconnect-dialog';
import type { AccountFacts, AiProblem, ConnectionState, ConnectionView } from '#app/lib/ai/model/port';
import { CHROME } from '../../support/fake-ai-services';
import { createFakeConnections, fakeView, GOOD_PROBE, NO_ROLES } from '../../support/fake-connections';
import { buttonsOf, render, textOf } from './render';

type Shown = Partial<Pick<ConnectionRowViewProps, 'outcome' | 'busy'>>;

const outcomeOf = (probe: typeof GOOD_PROBE) => runTest(createFakeConnections({ probe }), { connectionId: 'a', model: 'm' });

function row(connection: ConnectionView, shown: Shown = {}) {
  const { outcome = null, busy = null } = shown;
  const html = render(createElement(ConnectionRowView, { connection, outcome, busy, onAct: () => {} }));
  return { text: textOf(html), buttons: buttonsOf(html) };
}

const ready = ({ account = null, models = 14 }: { account?: AccountFacts | null; models?: number } = {}): ConnectionState => ({ state: 'ready', account, isKeyKept: true, models });
const problem = (kind: AiProblem): ConnectionState => ({ state: 'problem', problem: kind });

const AT_HOME = 'http://192.168.1.10:8080/v1';
const HERE = 'http://localhost:11434/v1';

describe('a connection that works', () => {
  it('says how many models it has, and what a test costs', () => {
    const { text, buttons } = row(fakeView({ provider: 'ollama', baseUrl: HERE, status: ready() }));
    assert.match(text, /^Ollama Works\. 14 models\. A test asks one short question\./u);
    assert.deepEqual(buttons, ['Test', 'Disconnect']);
    assert.match(row(fakeView({ provider: 'mistral', status: ready({ models: 1 }) })).text, /Works\. 1 model\./u);
  });

  it('says no number after an answer, which lists no models', () => {
    const { text } = row(fakeView({ provider: 'mistral', status: ready({ models: 0 }) }));
    assert.match(text, /^Mistral Works\. A test asks/u);
  });

  it('shows what is left of the money, and until when', () => {
    const account = { limitUsd: 5, leftUsd: 4.12, endsAt: '2027-01-26T12:00:00Z' };
    const withEnd = row(fakeView({ provider: 'openrouter', status: ready({ account }) }));
    assert.match(withEnd.text, /\$4\.12 left of \$5\.00, until 26 January\./u);
    assert.doesNotMatch(withEnd.text, /A test asks/u);
    assert.match(row(fakeView({ provider: 'openrouter', status: ready({ account: { ...account, endsAt: null } }) })).text, /\$4\.12 left of \$5\.00\./u);
  });

  it('warns about a key without a limit and offers to make a new one', () => {
    const { text, buttons } = row(fakeView({ provider: 'openrouter', status: ready({ account: { limitUsd: null, leftUsd: null, endsAt: null } }) }));
    assert.match(text, /This key has no limit/u);
    assert.deepEqual(buttons, ['Sign in again', 'Test', 'Disconnect']);
  });

  it('shows what a test has found', () => {
    const connection = fakeView({ provider: 'mistral', status: ready() });
    assert.match(row(connection, { outcome: { kind: 'ok', seconds: 1.2 } }).text, /It works\. The answer came after 1\.2 seconds\./u);
    assert.match(row(connection, { outcome: { kind: 'no-course' } }).text, /It works for the tutor\./u);
    assert.match(row(connection, { outcome: { kind: 'problem', problem: 'no-funds' } }).text, /The account has no credit left\./u);
  });

  it('tells a model that cannot hold a form from one that does not answer', async () => {
    assert.deepEqual(await outcomeOf(GOOD_PROBE), { kind: 'ok', seconds: 1.2 });
    assert.deepEqual(await outcomeOf({ ...GOOD_PROBE, schema: 'none' }), { kind: 'no-course' });
    assert.deepEqual(await outcomeOf({ ...GOOD_PROBE, problem: 'offline' }), { kind: 'problem', problem: 'offline' });
  });
});

describe('a connection that is not checked', () => {
  it('names the last day, or says that there was none', () => {
    const checked = row(fakeView({ provider: 'anthropic', status: { state: 'unchecked', since: Date.now() } }));
    assert.match(checked.text, /Last checked today\./u);
    assert.deepEqual(checked.buttons, ['Check', 'Disconnect']);
    assert.match(row(fakeView({ provider: 'anthropic' })).text, /Not checked/u);
  });

  it('offers nothing while the check runs', () => {
    const { text, buttons } = row(fakeView({ provider: 'mistral', status: { state: 'checking' } }));
    assert.match(text, /Checking\./u);
    assert.deepEqual(buttons, []);
  });
});

/** Where the place changes the sentence or the buttons, it has its own line below. */
const AT_A_PROVIDER = {
  'not-connected': ['The key was not kept on this device.', ['Type the key again', 'Disconnect']],
  'needs-key': ['The key was not kept on this device.', ['Type the key again', 'Disconnect']],
  'key-rejected': ['Anthropic does not accept this key.', ['Type the key again', 'Disconnect']],
  'no-funds': ['The account has no credit left.', ['Open Anthropic', 'Check', 'Disconnect']],
  'rate-limited': ['Anthropic has too much to do right now.', ['Check', 'Disconnect']],
  overloaded: ['Anthropic has too much to do right now.', ['Check', 'Disconnect']],
  'model-not-found': ['Anthropic does not have this model any more.', ['Check', 'Disconnect']],
  offline: ['This device has no connection right now.', ['Check', 'Disconnect']],
  unreachable: ['Anthropic gives no answer right now.', ['Check', 'Disconnect']],
  'permission-needed': ['Your browser has not been asked yet if this site may reach Anthropic.', ['Allow', 'Disconnect']],
  'permission-denied': ['Your browser does not let this site reach your network.', ['Check', 'Disconnect']],
  opaque: ['Anthropic refused this and does not tell a browser why.', ['Check', 'Disconnect']],
  'not-supported': ['This browser cannot use this connection.', ['Disconnect']],
  'other-tab': ['tab', ['Check', 'Disconnect']],
  refused: ['The check did not work.', ['Check', 'Disconnect']],
  'cut-off': ['The check did not work.', ['Check', 'Disconnect']],
  unreadable: ['The check did not work.', ['Check', 'Disconnect']],
  'too-long': ['The check did not work.', ['Check', 'Disconnect']],
  'not-installed': ['The check did not work.', ['Check', 'Disconnect']],
  'no-language': ['This model is not made for this language.', ['Disconnect']],
  'device-failed': ['The check did not work.', ['Check', 'Disconnect']],
  stopped: ['The check did not work.', ['Check', 'Disconnect']],
  failed: ['The check did not work.', ['Check', 'Disconnect']],
} as const satisfies Record<AiProblem, readonly [string, readonly string[]]>;

const ALL_PROBLEMS = [
  'not-connected', 'needs-key', 'key-rejected', 'no-funds', 'rate-limited', 'overloaded', 'model-not-found', 'offline', 'unreachable',
  'permission-needed', 'permission-denied', 'opaque', 'not-supported', 'other-tab', 'refused', 'cut-off', 'unreadable', 'too-long',
  'not-installed', 'no-language', 'device-failed', 'stopped', 'failed',
] as const satisfies readonly (keyof typeof AT_A_PROVIDER)[];

describe('a connection with a problem', () => {
  for (const kind of ALL_PROBLEMS) {
    it('has a sentence and a way on: ' + kind, () => {
      const [sentence, wanted] = AT_A_PROVIDER[kind];
      const { text, buttons } = row(fakeView({ provider: 'anthropic', status: problem(kind) }));
      assert.ok(text.includes(sentence), text);
      assert.deepEqual(buttons, wanted);
    });
  }

  it('sends to OpenRouter again, because a key from there comes from the sign-in', () => {
    const lost = row(fakeView({ provider: 'openrouter', status: { state: 'needs-key' } }));
    assert.deepEqual(lost.buttons, ['Sign in again', 'Disconnect']);
  });

  it('shows the setting of a program on this computer, and says that the browser may ask', () => {
    const { text, buttons } = row(fakeView({ provider: 'ollama', baseUrl: HERE, status: problem('unreachable') }));
    assert.match(text, /No answer from Ollama\. Is it running, and does it allow this site\? If your browser asks about this site, say yes/u);
    assert.deepEqual(buttons, ['Show the setting', 'Check', 'Disconnect']);
  });

  it('says how to take back a no to the browser', () => {
    const { text } = row(fakeView({ provider: 'custom', baseUrl: AT_HOME, status: problem('permission-denied') }));
    assert.match(text, /You said no once\. Press the sign beside the address of this page/u);
  });

  it('names the browsers that can, where this one cannot', () => {
    assert.match(row(fakeView({ provider: 'lmstudio', baseUrl: 'http://localhost:1234/v1', status: problem('not-supported') })).text, /Chrome, Edge and Firefox do/u);
    assert.match(row(fakeView({ provider: 'custom', baseUrl: AT_HOME, status: problem('not-supported') })).text, /plain http address in your home network/u);
  });
});

describe('disconnecting', () => {
  const connection = fakeView({ provider: 'openrouter' });
  const text = { roles: (roles: readonly string[]) => roles.join(', ') };

  it('names the roles that then have no model', () => {
    const ref = { connectionId: connection.id, model: 'm' };
    const affected = rolesOf(connection.id, { tutor: { connectionId: 'other', model: 'm' }, fast: ref, advanced: ref });
    assert.deepEqual(affected, ['fast', 'advanced']);
    assert.deepEqual(disconnectWords(connection, { affected, text }).map(({ key }) => key), ['disconnect.body', 'disconnect.there']);
  });

  it('speaks of a key only where there is one, and of roles only when some are lost', () => {
    assert.deepEqual(rolesOf(connection.id, NO_ROLES), []);
    assert.deepEqual(disconnectWords(connection, { affected: [], text }).map(({ key }) => key), ['disconnect.key', 'disconnect.there']);
    const local = fakeView({ provider: 'ollama', baseUrl: HERE });
    assert.deepEqual(disconnectWords(local, { affected: ['tutor'], text }).map(({ key }) => key), ['disconnect.address', 'disconnect.roles']);
  });
});

const form = (more: Partial<AddKeyProps>): string =>
  textOf(render(createElement(AddKey, { connections: createFakeConnections(), stay: true, again: null, onBack: null, onConnected: () => {}, ...more })));

describe('a key', () => {
  const KEY = 'marked-key-for-this-test';

  it('has a field that keeps it out of the markup', () => {
    const connections = createFakeConnections();
    const nothing = { connections, stay: true, again: null, onBack: null, onConnected: () => {} };
    const forms = [
      render(createElement(AddKey, nothing)),
      render(createElement(AddAddress, { ...nothing, browser: CHROME, again: fakeView({ provider: 'custom', baseUrl: 'https://ai.example.org/v1' }) })),
    ];
    for (const html of forms) {
      const fields = [...html.matchAll(/<input[^>]*type="password"[^>]*>/gu)].map(([field]) => field);
      assert.equal(fields.length, 1);
      assert.doesNotMatch(fields.join(''), /\svalue=/u);
      assert.match(fields.join(''), /autoComplete="off"/iu);
    }
  });

  it('is one of Mistral at first, one of whom the learner tapped, or one of the connection that lost it', () => {
    assert.match(form({}), /Your key from Mistral.*console\.mistral\.ai/u);
    assert.match(form({ initialProvider: 'openai' }), /Your key from OpenAI/u);
    assert.match(form({ again: fakeView({ provider: 'anthropic' }) }), /Your key from Anthropic/u);
  });

  it('stands in nothing that a screen reads after it was given', async () => {
    const connections = createFakeConnections();
    const { connection } = await connectWithKey(connections, { provider: 'anthropic', key: KEY, stay: true });
    assert.equal(connections.keyOf(connection.id), KEY);
    const views = await connections.list();
    const shown = views.map((view) => render(createElement(ConnectionRowView, { connection: view, outcome: null, busy: null, onAct: () => {} })));
    for (const said of [JSON.stringify(views), JSON.stringify(connections.calls), ...shown]) assert.ok(!said.includes(KEY));
  });
});
