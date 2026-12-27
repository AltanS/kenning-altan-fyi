/** A gate without a browser: the real host, with a model and a device that a test controls. */
import { setTimeout as pause } from 'node:timers/promises';

import type { GateChannel, OpenChannel } from '#app/lib/ai/model/gate-link';
import { createWireAdapter, type WireAdapter } from '#app/lib/ai/model/adapters/wire';
import { createGateHost, type GateHostPorts, type MakeAdapter } from '#app/lib/ai/model/gate-host';
import type { GateCommand, GateEvent, GateState, WireAsk } from '#app/lib/ai/model/gate-rpc';
import { defaultCaps, dialectOf, NO_USAGE, type AiProblem, type AskResult, type KeyCheck, type ModelInfo } from '#app/lib/ai/model/port';
import type { KeyStore } from '#app/lib/store/key-store';

export const GOOD_CHECK: KeyCheck = { ok: true, models: [], account: { limitUsd: 5, leftUsd: 4, endsAt: null } };
export const ASK: WireAsk = { purpose: 'test', system: 'system', messages: [{ role: 'user', content: 'Hallo' }], maxTokens: 10, thinking: 'off', stream: false };

export function infoOf(id: string): ModelInfo {
  return { id, name: null, caps: defaultCaps(dialectOf('openai')), capsFrom: 'default', price: null, priceFrom: 'unknown' };
}

export function answered(text: string): AskResult {
  return { ok: true, text, finish: 'stop', usage: NO_USAGE, schemaLevel: null, model: 'm', ms: { first: 1, total: 2 } };
}

export function unanswered(problem: AiProblem): Extract<AskResult, { ok: false }> {
  return { ok: false, problem, usage: NO_USAGE, retryAfterMs: null, mayHaveRun: false };
}

/** An adapter that answers what a test wants, and remembers the key of each call. */
export function fakeAdapter({ check = () => Promise.resolve(GOOD_CHECK), ask = () => Promise.resolve(answered('Guten Tag')) }: Partial<WireAdapter> = {}) {
  const keys: (string | null)[] = [];
  const makeAdapter: MakeAdapter = ({ readKey }) => ({
    check: () => {
      keys.push(readKey());
      return check();
    },
    ask: (question) => {
      keys.push(readKey());
      return ask(question);
    },
  });
  return { makeAdapter, keys };
}

/** The real adapter. Node has no `navigator.onLine`, so a cloud needs a browser that a test makes. */
export const inTheCloud: MakeAdapter = (input) =>
  createWireAdapter({
    ...input,
    place: 'cloud',
    surroundings: { isOnline: () => true, permission: () => Promise.resolve('unknown'), now: () => 0, sleep: () => Promise.resolve(), random: () => 0 },
  });

export function memoryKeys(kept: Record<string, string> = {}) {
  const held = new Map(Object.entries(kept));
  const store: KeyStore = {
    read: (id) => Promise.resolve(held.get(id) ?? null),
    write: (id, key) => Promise.resolve(void held.set(id, key)),
    forget: (id) => Promise.resolve(void held.delete(id)),
  };
  return { held, store };
}

export const OPEN: Extract<GateCommand, { type: 'open' }> = {
  type: 'open',
  database: 'db',
  connectionId: 'c1',
  provider: 'openrouter',
  baseUrl: 'https://openrouter.ai/api/v1',
};

interface Asked {
  id: number;
  answer: Promise<AskResult>;
}

async function until<Found>(find: () => Found | undefined): Promise<Found> {
  for (let tries = 0; tries < 200; tries += 1) {
    const found = find();
    if (found !== undefined) return found;
    await pause(1);
  }
  throw new Error('The gate said nothing.');
}

export function openHost(ports: Partial<GateHostPorts> = {}, open: Extract<GateCommand, { type: 'open' }> = OPEN) {
  const events: GateEvent[] = [];
  const run = createGateHost({
    emit: (event) => events.push(structuredClone(event)),
    keysIn: () => memoryKeys().store,
    makeAdapter: fakeAdapter().makeAdapter,
    send: () => Promise.reject(new TypeError('Failed to fetch')),
    whyNoAnswer: () => Promise.resolve('unreachable'),
    ...ports,
  });
  run(open);
  let lastId = 0;

  return {
    events,
    run,
    /** The state after everything that was asked so far. */
    async state(): Promise<GateState> {
      await pause(5);
      const last = events.findLast((event) => event.type === 'state');
      if (last === undefined) throw new Error('The gate has said no state.');
      return last.state;
    },
    check(): Promise<KeyCheck> {
      const id = (lastId += 1);
      run({ type: 'check', id });
      return until(() => events.flatMap((event) => (event.type === 'checked' && event.id === id ? [event.result] : []))[0]);
    },
    ask(request: Partial<WireAsk> = {}): Asked {
      const id = (lastId += 1);
      run({ type: 'ask', id, info: infoOf('m'), request: { ...ASK, ...request } });
      return { id, answer: until(() => events.flatMap((event) => (event.type === 'answer' && event.id === id ? [event.result] : []))[0]) };
    },
  };
}

interface OpenedChannel {
  /** Everything that the gate said, also what nobody heard any more. */
  events: GateEvent[];
  break: () => void;
  isStopped: () => boolean;
}

/** The channel of a browser, without the browser: copies cross it, and never at once. */
export function channelTo(ports: Partial<GateHostPorts>) {
  const channels: OpenedChannel[] = [];
  const openChannel: OpenChannel = (_target, { onEvent, onBroken }) => {
    const events: GateEvent[] = [];
    let isStopped = false;
    const run = createGateHost({
      emit: (event) => {
        const copy = structuredClone(event);
        events.push(copy);
        setTimeout(() => {
          if (!isStopped) onEvent(copy);
        }, 0);
      },
      keysIn: () => memoryKeys().store,
      makeAdapter: fakeAdapter().makeAdapter,
      send: () => Promise.reject(new TypeError('Failed to fetch')),
      whyNoAnswer: () => Promise.resolve('unreachable'),
      ...ports,
    });
    channels.push({ events, break: onBroken, isStopped: () => isStopped });
    const channel: GateChannel = {
      post: (command) => {
        const copy = structuredClone(command);
        setTimeout(() => {
          if (!isStopped) run(copy);
        }, 0);
      },
      stop: () => {
        isStopped = true;
      },
    };
    return channel;
  };
  return { openChannel, channels };
}
