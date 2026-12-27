/** The steps behind "Add a connection": what stays after a wrong key, which roles are set, and the trip to OpenRouter. */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { waitingQuestion } from '#app/components/model/waiting-question';
import { AI_SECTION, allowAndCheck, connectToAddress, connectWithKey, endSignIn, leaveForSignIn, setFirstRoles, wayBack } from '#app/components/settings/ai-connect';
import { isForTutor, roleFor, stepAgain } from '#app/components/settings/use-steps';
import type { SignInReturn, SignInStart } from '#app/lib/ai/model/sign-in';
import { OPENROUTER_DEFAULTS } from '#app/lib/own-course/maker-port';
import { createFakeAiServices } from '../../support/fake-ai-services';
import { createFakeConnections, fakeView, NO_ROLES } from '../../support/fake-connections';

const REJECTED = { ok: false, problem: 'key-rejected' } as const;

describe('a key', () => {
  const draft = { provider: 'anthropic', key: 'not-a-real-key', stay: true } as const;

  it('leaves no connection behind when it is wrong', async () => {
    const connections = createFakeConnections({ checks: { anthropic: REJECTED } });
    const { check } = await connectWithKey(connections, draft);
    assert.deepEqual(check, REJECTED);
    assert.deepEqual(await connections.list(), []);
  });

  it('that is good stays also when the account has no money', async () => {
    const connections = createFakeConnections({ checks: { anthropic: { ok: false, problem: 'no-funds' } } });
    await connectWithKey(connections, draft);
    assert.equal((await connections.list()).length, 1);
  });

  it('goes to the connection that is there, which a wrong one does not remove', async () => {
    const there = fakeView({ provider: 'anthropic', status: { state: 'needs-key' } });
    const connections = createFakeConnections({ connections: [there], checks: { anthropic: REJECTED } });
    const { connection } = await connectWithKey(connections, { ...draft, connectionId: there.id });
    assert.equal(connection.id, there.id);
    assert.deepEqual((await connections.list()).map(({ id }) => id), [there.id]);
  });
});

describe('an address', () => {
  const draft = { provider: 'custom', baseUrl: 'https://ai.example.org/v1', key: '', stay: true, connectionId: null } as const;

  it('is checked without a key where none was typed', async () => {
    const connections = createFakeConnections();
    await connectToAddress(connections, draft);
    assert.deepEqual(connections.calls.map(({ name }) => name), ['add', 'check']);
  });

  it('stays when it does not answer, and another one takes its place', async () => {
    const connections = createFakeConnections({ checks: { custom: { ok: false, problem: 'unreachable' } } });
    const { connection } = await connectToAddress(connections, draft);
    assert.equal((await connections.list()).length, 1);
    await connectToAddress(connections, { ...draft, baseUrl: 'https://other.example.org/v1', connectionId: connection.id });
    assert.deepEqual((await connections.list()).map(({ baseUrl }) => baseUrl), ['https://other.example.org/v1']);
  });

  it('that is there already is not added twice', async () => {
    const connections = createFakeConnections();
    await connectToAddress(connections, draft);
    await connectToAddress(connections, draft);
    assert.equal((await connections.list()).length, 1);
  });

  it('is checked again after the browser has asked the learner', async () => {
    const needed = { ok: false, problem: 'permission-needed' } as const;
    for (const [permission, isOk] of [['granted', true], ['denied', false]] as const) {
      const connections = createFakeConnections({ checks: { custom: needed }, permission });
      const { connection } = await connectToAddress(connections, draft);
      const { check } = await allowAndCheck(connections, connection);
      assert.equal(check.ok, isOk);
    }
  });
});

describe('the roles of a first connection', () => {
  const connectionId = 'a';

  it('are the two models of a course, and the tutor only for a learner who came from a question', async () => {
    for (const isAsked of [true, false]) {
      const connections = createFakeConnections();
      await setFirstRoles(connections, { connectionId, isForTutor: isAsked });
      const advanced = { connectionId, model: OPENROUTER_DEFAULTS.advanced };
      const fast = { connectionId, model: OPENROUTER_DEFAULTS.fast };
      assert.deepEqual(await connections.roles(), { tutor: isAsked ? advanced : null, fast, advanced });
    }
  });

  it('never change what the learner has chosen', async () => {
    const chosen = { connectionId: 'b', model: 'm' };
    const connections = createFakeConnections({ roles: { tutor: chosen, fast: chosen } });
    await setFirstRoles(connections, { connectionId, isForTutor: true });
    assert.deepEqual(await connections.roles(), { ...NO_ROLES, tutor: chosen, fast: chosen });
  });

  it('go to the place that the learner came from, else to the first empty one', () => {
    assert.equal(roleFor([{ at: 'first' }, { at: 'ways' }], NO_ROLES), 'tutor');
    assert.equal(roleFor([{ at: 'role', role: 'advanced', fresh: null }, { at: 'ways' }], NO_ROLES), 'advanced');
    const tutor = { connectionId, model: 'm' };
    assert.equal(roleFor([{ at: 'ways' }], { ...NO_ROLES, tutor }), 'fast');
    assert.equal(roleFor([{ at: 'ways' }], { tutor, fast: tutor, advanced: tutor }), null);
    assert.equal(isForTutor([{ at: 'ways' }]), false);
  });

  it('are not asked again for a connection that only needs its key or its address', () => {
    assert.equal(stepAgain(fakeView({ provider: 'openai' })).at, 'key');
    assert.equal(stepAgain(fakeView({ provider: 'jan', baseUrl: 'http://localhost:1337/v1' })).at, 'local');
    assert.equal(stepAgain(fakeView({ provider: 'custom', baseUrl: 'https://ai.example.org/v1' })).at, 'address');
  });
});

async function leave(path: string, { isAsked = true, connections = createFakeConnections() } = {}) {
  const starts: SignInStart[] = [];
  const ai = createFakeAiServices({ connections, path });
  await leaveForSignIn(
    {
      ...ai,
      startSignIn: async (start) => {
        starts.push(start);
        return 'https://openrouter.ai/auth';
      },
    },
    { stay: true, isForTutor: isAsked },
  );
  const [start] = starts;
  assert.ok(start !== undefined);
  return { ai, connections, start };
}

const returned = (start: SignInStart, code: string | null = 'code'): SignInReturn => ({
  answer: code === null ? null : { connectionId: start.connectionId, code, verifier: 'verifier' },
  back: start.back,
  stay: start.stay,
  draft: start.draft ?? null,
});

describe('the trip to OpenRouter', () => {
  beforeEach(() => waitingQuestion.keep(null));

  it('leads back to the word that was asked about, with the question and a tutor', async () => {
    waitingQuestion.keep('Is okulu the school or her school?');
    const { ai, connections, start } = await leave('/translate#en-tr/school');
    assert.deepEqual(ai.left, ['https://openrouter.ai/auth']);
    waitingQuestion.keep(null);

    assert.deepEqual(await endSignIn(connections, returned(start)), { state: 'connected' });
    assert.equal(wayBack(returned(start)), '/translate#en-tr/school');
    assert.equal(waitingQuestion.take(), 'Is okulu the school or her school?');
    assert.equal(waitingQuestion.take(), null);
    assert.equal((await connections.roles()).tutor?.model, OPENROUTER_DEFAULTS.advanced);
  });

  it('leads back to the AI section when it began in Settings, and sets no tutor', async () => {
    const { connections, start } = await leave('/settings?x=1', { isAsked: false });
    assert.equal(start.back, AI_SECTION);
    await endSignIn(connections, returned(start));
    const { tutor, advanced } = await connections.roles();
    assert.deepEqual([tutor, advanced?.model], [null, OPENROUTER_DEFAULTS.advanced]);
  });

  it('leaves nothing behind after a no, but keeps the question', async () => {
    waitingQuestion.keep('Why the dative?');
    const { connections, start } = await leave('/practice');
    assert.deepEqual(await endSignIn(connections, returned(start, null)), { state: 'stopped' });
    assert.deepEqual(await connections.list(), []);
    assert.equal(waitingQuestion.read(), 'Why the dative?');
  });

  it('says what went wrong, and keeps a connection that was there before', async () => {
    const before = fakeView({ provider: 'openrouter', status: { state: 'needs-key' } });
    const connections = createFakeConnections({ connections: [before], checks: { openrouter: { ok: false, problem: 'offline' } } });
    const { start } = await leave('/practice', { connections });
    assert.deepEqual(await endSignIn(connections, returned(start)), { state: 'failed', problem: 'offline' });
    assert.deepEqual((await connections.list()).map(({ id }) => id), [before.id]);
  });

  it('ends in the AI section when nobody knows where it began', () => {
    assert.equal(wayBack(null), AI_SECTION);
    assert.equal(wayBack({ answer: null, back: '/', stay: false, draft: null }), AI_SECTION);
  });
});
