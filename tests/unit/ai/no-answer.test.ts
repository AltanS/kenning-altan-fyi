/** "Failed to fetch" has many causes. The learner reads the one that they can do something about. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { whyNoAnswer, type NoAnswerFacts } from '#app/lib/ai/model/no-answer';
import type { Place } from '#app/lib/ai/model/port';
import type { NetworkPermission } from '#app/lib/ai/model/surroundings';

function facts(over: Partial<NoAnswerFacts> & { states?: Partial<Record<Place, NetworkPermission>> } = {}): NoAnswerFacts {
  return { isOnline: () => true, canReachPlainHttp: () => true, permission: (place) => Promise.resolve(over.states?.[place] ?? 'unknown'), ...over };
}

describe('no answer', () => {
  it('from a provider: the device is offline, or the provider is not there', async () => {
    assert.equal(await whyNoAnswer('openai', facts({ isOnline: () => false })), 'offline');
    assert.equal(await whyNoAnswer('https://ai.example.org', facts({ isOnline: () => false })), 'offline');
    assert.equal(await whyNoAnswer('openai', facts({ states: { 'home-network': 'denied', 'this-computer': 'denied' } })), 'unreachable');
  });

  it('from this computer: also without internet it is the server or the permission', async () => {
    const at = 'loopback:11434';
    assert.equal(await whyNoAnswer(at, facts({ isOnline: () => false })), 'unreachable');
    assert.equal(await whyNoAnswer(at, facts({ states: { 'this-computer': 'denied' } })), 'permission-denied');
    assert.equal(await whyNoAnswer(at, facts({ states: { 'home-network': 'denied' } })), 'unreachable');
  });

  it('while the browser has not asked: the server is off, because Chrome asks only when somebody answers', async () => {
    assert.equal(await whyNoAnswer('loopback:11434', facts({ states: { 'this-computer': 'prompt' } })), 'unreachable');
    assert.equal(await whyNoAnswer('http://nas:11434', facts({ states: { 'home-network': 'prompt' } })), 'unreachable');
  });

  it('from the home network', async () => {
    const denied = facts({ states: { 'home-network': 'denied' } });
    assert.equal(await whyNoAnswer('http://nas:11434', denied), 'permission-denied');
    assert.equal(await whyNoAnswer('https://ollama.tail1234.ts.net', denied), 'permission-denied');
    assert.equal(await whyNoAnswer('http://nas:11434', facts({ canReachPlainHttp: () => false })), 'not-supported');
    assert.equal(await whyNoAnswer('http://nas:11434', facts({ isOnline: () => false })), 'unreachable');
  });
});
