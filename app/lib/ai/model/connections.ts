/**
 * The connections of this device, as Settings and the first-use sheets use them. The page side: a key passes through to
 * its gate and is kept in no variable here, and nothing that comes back can hold one.
 */
import type { KvValues, Live } from '#app/lib/store/ports';
import type { Desks } from './desks';
import type { GateLink } from './gate-link';
import type { KeptConnections } from './kept-connections';
import { modelKey } from './model-info';
import type { ModelInfos } from './model-infos';
import { connectionFrom } from './new-connection';
import { ownEngineOf, type OwnEngines } from './own-engines';
import { dialectOf, type AskResult, type Connection, type Connections, type ConnectionState, type ConnectionView, type KeyCheck, type ModelRef } from './port';
import { probeModel } from './probe';
import { stateOf, type Statuses } from './statuses';
import type { Surroundings } from './surroundings';

export interface ConnectionsDeps {
  kept: KeptConnections;
  /** The rows of now. */
  list: () => Promise<Connection[]>;
  find: (connectionId: string) => Promise<Connection | null>;
  ownEngines: OwnEngines;
  desks: Desks;
  infos: ModelInfos;
  statuses: Statuses;
  onResult: (connectionId: string, result: AskResult) => void;
  listeners: Set<() => void>;
  live: Live;
  permission: Surroundings['permission'];
  now: () => number;
  newId: () => string;
}

function needsKey({ provider }: Connection): boolean {
  const { auth } = dialectOf(provider);
  return auth === 'bearer' || auth === 'x-api-key';
}

/** What the device keeps beside the connections and says something about their state. */
interface Kept {
  stay: boolean;
  probes: KvValues['aiProbes'];
}

/** A test asks the connection too, and its day is kept. null: no model of it was ever tested. */
function lastTestOf(connectionId: string, probes: Kept['probes']): number | null {
  const start = modelKey({ connectionId, model: '' });
  const times = Object.entries(probes).flatMap(([key, { at }]) => (key.startsWith(start) ? [at] : []));
  return times.length === 0 ? null : Math.max(...times);
}

/** Resolves when no key is on the device any more. Subscribe before the command goes out. */
function untilNotKept(gate: GateLink): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = gate.subscribe(() => {
      const state = gate.state();
      if (state !== null && state.isKept && state.problem !== 'failed') return;
      stop();
      if (state === null || state.isKept) {
        reject(new Error('The key may still be on this device.'));
        return;
      }
      resolve();
    });
  });
}

export function createConnections(deps: ConnectionsDeps): Connections {
  const { kept, list, find, ownEngines, desks, infos, statuses, onResult, listeners, live, permission, now, newId } = deps;
  let stopWatching: (() => void) | null = null;
  /** When a check of this page has worked last. */
  const checkedAt = new Map<string, number>();

  async function theOne(connectionId: string): Promise<Connection> {
    const connection = await find(connectionId);
    if (connection === null) throw new Error('No connection ' + connectionId);
    return connection;
  }

  function theGate(connection: Connection): GateLink {
    const gate = desks.keyGateOf(connection);
    if (gate === null) throw new Error('No key goes to ' + connection.label);
    return gate;
  }

  /** What to say about a connection that this page has not used yet. No gate is started for it. */
  function unusedState(connection: Connection, { stay, probes }: Kept): ConnectionState {
    const { id } = connection;
    const hasKey = desks.stateOf(id)?.hasKey ?? stay;
    return needsKey(connection) && !hasKey ? { state: 'needs-key' } : { state: 'unchecked', since: checkedAt.get(id) ?? lastTestOf(id, probes) };
  }

  const readKept = async (): Promise<Kept> => {
    const [stay, probes] = await Promise.all([kept.stay(), kept.probes()]);
    return { stay, probes };
  };

  function viewOf(connection: Connection, values: Kept): ConnectionView {
    return { ...connection, status: statuses.of(connection.id) ?? unusedState(connection, values) };
  }

  async function checked(connection: Connection, read: () => Promise<KeyCheck>): Promise<KeyCheck> {
    const { id } = connection;
    statuses.set(id, { state: 'checking' });
    try {
      const check = await read();
      if (!check.ok) {
        statuses.set(id, stateOf(check.problem));
        return check;
      }
      const models = await infos.keep(connection, check.models);
      checkedAt.set(id, now());
      statuses.set(id, { state: 'ready', account: check.account, isKeyKept: desks.stateOf(id)?.isKept ?? false, models: models.length });
      return { ...check, models };
    } catch (cause) {
      statuses.set(id, null);
      throw cause;
    }
  }

  const check = (connection: Connection): Promise<KeyCheck> => checked(connection, () => desks.of(connection).check());

  async function test(ref: ModelRef): ReturnType<Connections['test']> {
    const connection = await theOne(ref.connectionId);
    const info = await infos.untested(connection, ref.model);
    if (info === null) throw new Error('No model ' + ref.model);
    const probe = await probeModel({
      at: now(),
      ask: async (request) => {
        const result = await desks.of(connection).ask(info, request);
        onResult(connection.id, result);
        return result;
      },
    });
    // A test that broke off does not take away what an earlier one found. One that was cut has found something: this
    // model thinks whatever it is told.
    if (probe.problem === null || probe.problem === 'cut-off') await kept.keepProbe(ref, probe);
    return probe;
  }

  /** Off: the key goes from the device and stays in memory until this page is closed. */
  async function stayAt(connection: Connection, stay: boolean): Promise<void> {
    // A key that a gate does not hold cannot be kept, so none is started for it.
    if (stay && desks.stateOf(connection.id) === null) return;
    const gate = desks.keyGateOf(connection);
    if (gate === null) return;
    const isGone = stay ? null : untilNotKept(gate);
    gate.setStay(stay);
    await isGone;
  }

  function tell(): void {
    for (const listener of listeners) listener();
  }

  return {
    async list() {
      const [connections, values] = await Promise.all([list(), readKept()]);
      const others = connections.filter(({ provider }) => ownEngineOf(provider) === null);
      return [...others.map((connection) => viewOf(connection, values)), ...(await ownEngines.views())];
    },
    async add(draft) {
      return viewOf(await kept.add(connectionFrom(draft, { id: ownEngineOf(draft.provider) ?? newId(), addedAt: now() })), await readKept());
    },
    async giveKey(connectionId, key, opts) {
      const connection = await theOne(connectionId);
      return checked(connection, () => theGate(connection).giveKey(key, opts));
    },
    async finishSignIn(connectionId, answer, opts) {
      const connection = await theOne(connectionId);
      return checked(connection, () => theGate(connection).finishSignIn(answer, opts));
    },
    check: async (connectionId) => check(await theOne(connectionId)),
    /** The request of a check is what makes the browser ask. A browser without this question lets everybody in. */
    async askPermission(connectionId) {
      const connection = await theOne(connectionId);
      await check(connection);
      const answer = await permission(connection.place);
      return answer === 'granted' || answer === 'unknown' ? 'granted' : 'denied';
    },
    test,
    async remove(connectionId) {
      const connection = await theOne(connectionId);
      // First the key. When it cannot be deleted, the connection stays in the list, and the learner can try again.
      await desks.keyGateOf(connection)?.forget();
      await kept.remove(connectionId);
      desks.close(connectionId);
      infos.forget(connectionId);
      statuses.forget(connectionId);
      checkedAt.delete(connectionId);
      tell();
    },
    async setStay(stay) {
      await kept.setStay(stay);
      await Promise.all((await list()).map((connection) => stayAt(connection, stay)));
    },
    roles: kept.roles,
    async setRole(role, ref) {
      // An engine of this page is kept from here on, although nobody has added it.
      if (ref !== null) await kept.add(await theOne(ref.connectionId));
      await kept.setRole(role, ref);
    },
    subscribe(listener) {
      listeners.add(listener);
      // Another tab can change the rows too.
      stopWatching ??= live.watch(() => Promise.all([kept.list(), kept.roles(), kept.stay(), kept.probes(), kept.stoppedFiles()]), tell);
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        stopWatching?.();
        stopWatching = null;
      };
    },
  };
}
