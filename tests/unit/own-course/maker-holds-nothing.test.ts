/**
 * The maker reads texts that a model wrote, so it must be able to do nothing with them: it holds no key and it has no
 * network. The policy of its file is the lock (gate-policy.test.ts, connect.test.ts). This reads what the file loads.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { chainTo, modulesFrom } from '../shell/module-graph';

const WORKER = 'app/lib/own-course/worker/own-course-maker.worker.ts';
const loaded = modulesFrom(WORKER);
const files = [...loaded.keys()].filter((name) => /^app\/.*\.tsx?$/u.test(name));

/** What holds a key, or goes out with one. gate-rpc.ts and port.ts are only names and types. */
const FORBIDDEN = /^app\/lib\/ai\/model\/(?:gate(?!-rpc)|door|adapter|sign-in)|key-store|own-course\/(?:page-models|client)\.ts$/u;
const NETWORK = /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|WebTransport/u;

describe('the file of the maker', () => {
  it('is walked, so an empty result means something', () => {
    for (const part of ['app/lib/own-course/run.ts', 'app/lib/store/maker-store.ts', 'app/lib/ai/model/port.ts']) assert.ok(loaded.has(part), part);
  });

  it('loads nothing that holds a key or starts a gate', () => {
    assert.deepEqual(files.filter((file) => FORBIDDEN.test(file)).map((file) => chainTo(file, loaded)), []);
  });

  it('calls no network', () => {
    const callers = files.filter((file) => NETWORK.test(readFileSync(file, 'utf8').replaceAll(/\/\*[\s\S]*?\*\/|\/\/.*$/gmu, '')));
    assert.deepEqual(callers, []);
  });
});
