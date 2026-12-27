/**
 * An airplane-mode journey from start to finish: install online, cut the network, then open screens, read packs,
 * save words, keep notes, answer exercises, reload, and ask the tutor (cloud fails fast; written voice and device
 * model keep answering).
 */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';

import { createWireAdapter } from '#app/lib/ai/model/adapters/wire';
import { startingCaps } from '#app/lib/ai/model/caps';
import type { Desk } from '#app/lib/ai/model/desks';
import { doorPolicy, gatePolicy } from '#app/lib/ai/model/gate-rpc';
import { linkGate } from '#app/lib/ai/model/gate-link';
import { keepConnections } from '#app/lib/ai/model/kept-connections';
import { createModelLayer } from '#app/lib/ai/model/model-layer';
import { dialectOf, NO_USAGE, type AskRequest } from '#app/lib/ai/model/port';
import { bundledModel } from '#app/lib/ai/model/prices';
import type { TutorContent } from '#app/lib/ai/tutor/content';
import { createTutorNotes } from '#app/lib/ai/tutor/notes';
import { createTutor } from '#app/lib/ai/tutor/tutor';
import { PACKS_CACHE } from '#app/lib/packs/manifest';
import { ISOLATION_HEADER } from '#app/lib/shell/contract';
import { POLICY_HEADER } from '#app/lib/shell/policy';
import { describeShell, doorDocument } from '#app/lib/shell/shell-file';
import { createStore } from '#app/lib/store/dexie-store';
import { learnerItemId } from '#app/lib/store/ports';
import { skillKey } from '#app/lib/tutor/types';
import { fillServiceWorker } from '../../../scripts/build-precache';
import { createFakeChat } from '../../support/fake-providers/chat';
import { asFetch, GOOD_KEY } from '../../support/fake-providers/fake';
import { channelTo, memoryKeys } from '../ai/gate-fakes';
import { NOW, TODAY, unit } from '../practice/helpers';
import { confirmedClock, countingFold, learnerItem } from '../store/fixtures';
import { ORIGIN, runWorker } from './service-worker-sandbox';

const GATE_PATH = '/assets/gate.worker-Air1.js';
const HTML = '<!DOCTYPE html><script>start()</script>';
const ASSETS = [GATE_PATH, '/assets/app-1.js'];
const SHELL = describeShell({ html: HTML, files: ASSETS });
const DOOR = doorDocument(GATE_PATH);
const PACK_URL = '/packs/course-tr.abcd1234.json';
const PACK_BODY = '{"id":"tr","units":[]}';
const DEVICE_FILE = 'gemma-4-E4B-it-gpu@06ae3ca3';
const ASK: AskRequest = { purpose: 'tutor:ask-word', system: 'Help.', messages: [{ role: 'user', content: 'ev?' }], maxTokens: 120, thinking: 'off' };

const UNIT = unit(1, {
  rule: {
    short: { en: 'The goal takes -e or -a.', de: 'Das Ziel nimmt -e oder -a.' },
    body: { en: 'Where to? Dative.', de: 'Wohin? Dativ.' },
    examples: [{ target: 'ev|e|', gloss: { en: 'home', de: 'nach Hause' } }],
    contrast: {},
  },
});
const TAG = { id: 'tr.dat', unit: UNIT.id, say: { en: 'Going somewhere takes the dative.', de: 'Wohin man geht, steht im Dativ.' } };
const CONTENT: TutorContent = { units: async () => ({ units: [UNIT], tags: [TAG] }), scenes: async () => [], lexicon: async () => null };

function deviceDesk(): Desk {
  const caps = startingCaps(dialectOf('device'));
  return {
    check: () => Promise.resolve({ ok: true, account: null, models: [{ id: DEVICE_FILE, name: 'Gemma 4 E4B', caps, capsFrom: 'default', price: null, priceFrom: 'free' }] }),
    ask: ({ id }) => Promise.resolve({ ok: true, text: 'Ev means house.', finish: 'stop', usage: { ...NO_USAGE, usd: 0, usdFrom: 'free' }, schemaLevel: null, model: id, ms: { first: 5, total: 10 } }),
  };
}

describe('airplane mode journey', () => {
  it('keeps screens, packs, local data, notes, written voice and device model working after the network drops', async () => {
    let isOnline = true;
    const swSource = await readFile(new URL('../../../public/sw.js', import.meta.url), 'utf8');
    const worker = runWorker({
      source: fillServiceWorker({ source: swSource, shell: SHELL, doorDocument: DOOR }),
      network: ({ pathname }) => {
        if (!isOnline) return Promise.reject(new TypeError('Failed to fetch'));
        if (pathname === '/') return Promise.resolve(new Response(HTML));
        if (pathname === '/precache.json') return Promise.resolve(Response.json({ version: 1, stamp: SHELL.stamp, assets: ASSETS }));
        return Promise.resolve(new Response(pathname === GATE_PATH ? 'gate()' : pathname));
      },
    });
    await worker.fire('install');
    await worker.fire('activate');
    const packsCache = await worker.caches.open(PACKS_CACHE);
    await packsCache.put(PACK_URL, new Response(PACK_BODY, { headers: { 'Content-Type': 'application/json' } }));
    worker.asked.length = 0;

    // 1. Cut the network (airplane mode).
    isOnline = false;

    // 2. Every local-first app screen, cached pack, and local gate/door answers from cache with zero network traffic.
    for (const path of ['/', '/practice', '/practice/talk/free', '/saved', '/notes', '/settings']) {
      const response = await worker.ask(path, { mode: 'navigate' });
      assert.equal(await response?.text(), HTML, path);
      assert.equal(response?.headers.get(ISOLATION_HEADER.name), ISOLATION_HEADER.value);
    }
    assert.equal(await (await worker.ask(PACK_URL))?.text(), PACK_BODY);
    const localGate = await worker.ask(`${GATE_PATH}?to=loopback%3A11434`);
    assert.equal(localGate?.headers.get(POLICY_HEADER), gatePolicy('loopback:11434'));
    const homeDoor = await worker.ask('/door?to=http%3A%2F%2F192.168.1.10%3A11434', { mode: 'navigate' });
    assert.equal(homeDoor?.headers.get(POLICY_HEADER), doorPolicy('http://192.168.1.10:11434'));
    assert.deepEqual(worker.asked, []);
    const accountRedirect = await worker.ask('/account', { mode: 'navigate' });
    assert.equal(accountRedirect?.status, 302);
    assert.equal(accountRedirect?.headers.get('location'), `${ORIGIN}/offline?next=%2Faccount`);

    // 3. Learner data (saved word, practice answer, kept tutor note) persists across a reload while offline.
    const dbName = 'airplane-journey-db';
    const store = createStore({ fold: countingFold, clock: confirmedClock(), name: dbName });
    const itemId = learnerItemId({ lang: 'tr', lemma: 'ev', glossLang: 'en' });
    await store.rows.items.put({ ...learnerItem(itemId, 'tr'), lemma: 'ev', gloss: 'house', source: 'looked-up' });
    await store.reviews.append({
      id: 'rev-1',
      itemKey: skillKey('tr', UNIT.id),
      at: NOW,
      day: TODAY,
      deviceId: 'phone',
      kind: 'answer',
      exercise: 'gap',
      exerciseId: `${UNIT.id}.1`,
      verdict: 'correct',
      rating: 'good',
      hintUsed: false,
      retry: false,
    });
    const notes = createTutorNotes({ store, content: CONTENT, now: () => NOW });
    const kept = await notes.keep({
      schema: 1,
      anchor: { kind: 'word', lang: 'tr', lemma: 'ev', itemId, conceptId: null },
      question: 'What does ev mean?',
      blocks: [{ kind: 'written', from: 'word-list', text: 'ev = house', unitId: null }],
      talk: null,
    });

    const reloaded = createStore({ fold: countingFold, clock: confirmedClock(), name: dbName });
    assert.equal((await reloaded.rows.items.get(itemId))?.lemma, 'ev');
    assert.equal((await reloaded.reviews.since(0)).length, 1);
    assert.equal((await reloaded.rows.documents.get(kept.id))?.kind, 'tutor-note');

    // 4. Cloud AI fails fast as offline without hitting fetch, while device AI and the written voice still answer.
    const held = memoryKeys();
    const fakeCloud = createFakeChat('openrouter');
    let cloudFetches = 0;
    const send: typeof fetch = (input, init) => {
      if (!isOnline) {
        cloudFetches += 1;
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      return asFetch(fakeCloud)(input, init);
    };
    const { openChannel } = channelTo({
      makeAdapter: ({ dialect, baseUrl, readKey }) =>
        createWireAdapter({
          send,
          dialect,
          place: dialect.place,
          baseUrl,
          readKey,
          surroundings: { isOnline: () => isOnline, permission: () => Promise.resolve('unknown'), now: () => NOW, sleep: () => Promise.resolve(), random: () => 0.5 },
        }),
      keysIn: () => held.store,
      send,
    });
    const layer = createModelLayer({
      kept: keepConnections(reloaded.kv),
      live: reloaded.live,
      linkGate: (connection) => linkGate({ connection, database: dbName, openChannel }),
      engines: { device: deviceDesk(), browser: { check: () => Promise.resolve({ ok: false, problem: 'not-supported' }), ask: () => Promise.resolve({ ok: false, problem: 'not-supported', usage: NO_USAGE, retryAfterMs: null, mayHaveRun: false }) } },
      permission: () => Promise.resolve('unknown'),
      findBundled: bundledModel,
      now: () => NOW,
      newId: () => 'conn-cloud',
    });

    // Connect cloud while online, then return to airplane mode.
    isOnline = true;
    const cloud = await layer.connections.add({ provider: 'openrouter' });
    assert.equal((await layer.connections.giveKey(cloud.id, GOOD_KEY, { stay: true })).ok, true);
    isOnline = false;

    const cloudResult = await layer.port.ask({ connectionId: cloud.id, model: 'case:plain' }, ASK);
    assert.equal(cloudResult.ok, false);
    assert.equal(!cloudResult.ok && cloudResult.problem, 'offline');
    assert.equal(!cloudResult.ok && cloudResult.mayHaveRun, false);
    assert.equal(cloudFetches, 0);

    const deviceRef = { connectionId: 'device', model: DEVICE_FILE };
    const tutor = createTutor({
      store: reloaded,
      content: CONTENT,
      port: layer.port,
      check: () => null,
      info: ({ family, lang }) => ({ standing: 'untested', family, lang, samples: null, wrong: null, misfit: null, readBy: null }),
      slotText: ({ key }) => key,
      model: async () => ({ ref: deviceRef, provider: 'device', place: 'device', name: null, maker: null, label: 'Gemma 4 E4B', cls: 'small', family: 'gemma-4-e4b' }),
      talk: { secondLook: async () => ({ state: 'no-model' }), openTalk: async () => null },
      wishText: ({ key, values }) => `${key} ${values.title}`,
      now: () => NOW,
    });
    const written = await tutor.written({ kind: 'rule', lang: 'tr', unitId: UNIT.id });
    assert.ok(written.length > 0);
    const localAnswer = await tutor.ask({ kind: 'word', lang: 'tr', lemma: 'ev', itemId, conceptId: null }, { question: 'What is ev?' });
    assert.equal(localAnswer.state === 'ok' && localAnswer.value, 'Ev means house.');
  });
});
