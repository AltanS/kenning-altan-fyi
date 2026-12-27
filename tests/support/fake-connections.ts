/**
 * Connections with no gate, no key store and no network behind them, for every test of a screen that adds a model.
 *
 * EVERY STATE CAN BE SET, with `set` for one that is there and with `checks` for what the next check says. It does
 * what the real ones promise and nothing more: a key goes in and never comes out in an answer, `remove` empties the
 * roles, and every change calls the listeners. `connections` is what `list` gives: whether the device or the browser
 * can answer is for the test to say.
 */
import { gateTargetOf } from '#app/lib/ai/model/gate-rpc';
import {
  defaultCaps,
  dialectOf,
  type Connection,
  type ConnectionDraft,
  type Connections,
  type ConnectionState,
  type ConnectionView,
  type KeyCheck,
  type ModelInfo,
  type Place,
  type Probe,
  type ProviderId,
  type Role,
  type Roles,
} from '#app/lib/ai/model/port';
import type { Kv } from '#app/lib/store/ports';

export const NO_ROLES: Roles = { tutor: null, fast: null, advanced: null };

/** One model as a provider lists it. Without a price nobody has told us one. */
export function fakeInfo(id: string, more: Partial<ModelInfo> = {}): ModelInfo {
  return { id, name: null, caps: defaultCaps(dialectOf('openrouter')), capsFrom: 'default', price: null, priceFrom: 'unknown', ...more };
}

export const GOOD_PROBE: Probe = { at: 0, schema: 'strict', streams: true, thinkingOff: true, firstMs: 1200, tokensPerSecond: 40, problem: null };

interface FakeViewInput {
  provider: ProviderId;
  status?: ConnectionState;
  baseUrl?: string | null;
  id?: string;
}

function placeOf(provider: ProviderId, baseUrl: string | null): Place {
  if (baseUrl === null || !URL.canParse(baseUrl)) return dialectOf(provider).place;
  const target = gateTargetOf(new URL(baseUrl));
  if ('refused' in target) throw new Error('No gate may reach ' + baseUrl);
  if (target.target.startsWith('loopback:')) return 'this-computer';
  if (target.kind === 'door') return 'home-network';
  return provider === 'custom' ? 'address' : 'cloud';
}

/** A connection in the state that a test wants to see. */
export function fakeView({ provider, status = { state: 'unchecked', since: null }, baseUrl = null, id = 'fake-' + provider }: FakeViewInput): ConnectionView {
  const dialect = dialectOf(provider);
  const address = baseUrl ?? dialect.baseUrl;
  return { id, provider, protocol: dialect.protocol, place: placeOf(provider, address), baseUrl: address, target: null, label: provider, addedAt: 0, status };
}

/** One thing that a screen asked for. The key is never in it. */
export interface FakeCall {
  name: 'add' | 'giveKey' | 'finishSignIn' | 'check' | 'askPermission' | 'test' | 'remove' | 'setStay' | 'setRole';
  about: string;
}

export interface FakeConnectionsInput {
  connections?: readonly ConnectionView[];
  roles?: Partial<Roles>;
  /** What a check says, a check with a key too. Left out: one model without a price. */
  checks?: Partial<Record<ProviderId, KeyCheck>>;
  probe?: Probe;
  permission?: 'granted' | 'denied';
  /** Where `setStay` writes `aiStay`. Left out: only `calls` tells of it. */
  kv?: Pick<Kv, 'set'>;
}

export interface FakeConnections extends Connections {
  readonly calls: readonly FakeCall[];
  set: (connectionId: string, status: ConnectionState) => void;
  /** From now on a check of this provider says this. */
  answer: (provider: ProviderId, check: KeyCheck) => void;
  /** What the screen handed in, so that a test can say that it arrived. No real one has this. */
  keyOf: (connectionId: string) => string | null;
}

/** The list has at most one of each. */
const ONE_ENTRY: ReadonlySet<ProviderId> = new Set(['device', 'browser']);

const ONE_MODEL: KeyCheck = { ok: true, models: [fakeInfo('some-model')], account: null };

function stateAfter(check: KeyCheck, isKeyKept: boolean): ConnectionState {
  if (check.ok) return { state: 'ready', account: check.account, isKeyKept, models: check.models.length };
  return check.problem === 'needs-key' ? { state: 'needs-key' } : { state: 'problem', problem: check.problem };
}

export function createFakeConnections(input: FakeConnectionsInput = {}): FakeConnections {
  const { probe = GOOD_PROBE, permission = 'granted', kv } = input;
  let views = [...(input.connections ?? [])];
  let roles: Roles = { ...NO_ROLES, ...input.roles };
  const checks = new Map<ProviderId, KeyCheck>();
  for (const { provider } of views) checks.set(provider, input.checks?.[provider] ?? ONE_MODEL);
  const calls: FakeCall[] = [];
  const keys = new Map<string, string>();
  const listeners = new Set<() => void>();

  const changed = (): void => {
    for (const listener of listeners) listener();
  };
  const viewOf = (id: string): ConnectionView => {
    const view = views.find((one) => one.id === id);
    if (view === undefined) throw new Error('No connection ' + id);
    return view;
  };
  const set = (id: string, status: ConnectionState): void => {
    views = views.map((view) => (view.id === id ? { ...view, status } : view));
    changed();
  };
  const checkOf = ({ provider }: Pick<Connection, 'provider'>): KeyCheck => checks.get(provider) ?? input.checks?.[provider] ?? ONE_MODEL;

  async function settle(id: string, isKeyKept: boolean): Promise<KeyCheck> {
    const check = checkOf(viewOf(id));
    set(id, { state: 'checking' });
    await Promise.resolve();
    set(id, stateAfter(check, isKeyKept));
    return check;
  }

  return {
    calls,
    set,
    answer: (provider, check) => void checks.set(provider, check),
    keyOf: (id) => keys.get(id) ?? null,
    list: async () => views,
    async add(draft: ConnectionDraft) {
      calls.push({ name: 'add', about: draft.provider });
      const own = views.find(({ provider }) => provider === draft.provider && ONE_ENTRY.has(provider));
      if (own !== undefined) return own;
      const view = fakeView({ ...draft, id: draft.provider + '-' + String(calls.length) });
      views = [...views, view];
      changed();
      return view;
    },
    async giveKey(id, key, { stay }) {
      calls.push({ name: 'giveKey', about: id });
      keys.set(id, key);
      return settle(id, stay);
    },
    async finishSignIn(id, _answer, { stay }) {
      calls.push({ name: 'finishSignIn', about: id });
      return settle(id, stay);
    },
    async check(id) {
      calls.push({ name: 'check', about: id });
      return settle(id, false);
    },
    async askPermission(id) {
      calls.push({ name: 'askPermission', about: id });
      const before = checkOf(viewOf(id));
      // The browser has answered, so the next check has another reason or none.
      if (!before.ok && before.problem === 'permission-needed') {
        checks.set(viewOf(id).provider, permission === 'granted' ? ONE_MODEL : { ok: false, problem: 'permission-denied' });
      }
      return permission;
    },
    async test({ connectionId, model }) {
      calls.push({ name: 'test', about: connectionId + ' ' + model });
      return probe;
    },
    async remove(id) {
      calls.push({ name: 'remove', about: id });
      keys.delete(id);
      views = views.filter((view) => view.id !== id);
      const without = (role: Role): Roles[Role] => (roles[role]?.connectionId === id ? null : roles[role]);
      roles = { tutor: without('tutor'), fast: without('fast'), advanced: without('advanced') };
      changed();
    },
    async setStay(stay) {
      calls.push({ name: 'setStay', about: String(stay) });
      await kv?.set('aiStay', stay);
    },
    roles: async () => roles,
    async setRole(role, ref) {
      calls.push({ name: 'setRole', about: role + ' ' + (ref === null ? 'nobody' : ref.connectionId + ' ' + ref.model) });
      roles = { ...roles, [role]: ref };
      changed();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
