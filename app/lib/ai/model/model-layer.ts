/**
 * The model layer of one page: the port that the tutor and the course maker ask, and the connections that Settings
 * works with. page-layer.ts makes it in a real browser, a test makes it with gates and engines of its own.
 */
import type { Live } from '#app/lib/store/ports';
import { createConnections } from './connections';
import { createDesks, type DesksDeps } from './desks';
import type { GateState } from './gate-rpc';
import type { KeptConnections } from './kept-connections';
import { createModelInfos, type FindBundled } from './model-infos';
import { createOwnEngines } from './own-engines';
import type { AskResult, Connection, Connections, ModelPort } from './port';
import { createRouter } from './router';
import { createStatuses, isAboutTheConnection, stateOf } from './statuses';
import type { Surroundings } from './surroundings';

export interface ModelLayerDeps extends Pick<DesksDeps, 'linkGate' | 'engines'> {
  /** Only one per page, because it makes its changes one after the other. */
  kept: KeptConnections;
  live: Live;
  permission: Surroundings['permission'];
  findBundled: FindBundled;
  now: () => number;
  newId: () => string;
}

export interface ModelLayer {
  port: ModelPort;
  connections: Connections;
  /** Ends every gate, and with it every key that is only in memory. For a sign-out. The next call starts a new one. */
  close: () => void;
}

export function createModelLayer({ kept, live, linkGate, engines, permission, findBundled, now, newId }: ModelLayerDeps): ModelLayer {
  const listeners = new Set<() => void>();
  const statuses = createStatuses(() => {
    for (const listener of listeners) listener();
  });
  const desks = createDesks({ linkGate, engines, onGateState });
  const ownEngines = createOwnEngines({ kept, desks });
  const infos = createModelInfos({ readProbes: kept.probes, checkHere: (connection) => desks.of(connection).check(), findBundled });

  /** A gate that crashed has lost a key that was only in memory, so what the last check said is over. */
  function onGateState(connectionId: string, state: GateState | null): void {
    const before = statuses.of(connectionId);
    if (before?.state !== 'ready') return;
    if (state === null) {
      statuses.set(connectionId, null);
      return;
    }
    if (state.isKept !== before.isKeyKept) statuses.set(connectionId, { ...before, isKeyKept: state.isKept });
  }

  function onResult(connectionId: string, result: AskResult): void {
    const before = statuses.of(connectionId);
    // A check that runs beside it says more.
    if (before?.state === 'checking') return;
    if (!result.ok) {
      if (isAboutTheConnection(result.problem)) statuses.set(connectionId, stateOf(result.problem));
      return;
    }
    if (before?.state === 'ready') return;
    const gate = desks.stateOf(connectionId);
    // An answer lists no models, so the number is the one of the last check.
    statuses.set(connectionId, { state: 'ready', account: gate?.account ?? null, isKeyKept: gate?.isKept ?? false, models: infos.countOf(connectionId) });
  }

  /** The rows of now. A gate whose connection was removed in another tab ends here. */
  async function list(): Promise<Connection[]> {
    const connections = await kept.list();
    const ids = new Set(connections.map(({ id }) => id));
    for (const id of desks.open()) if (!ids.has(id)) desks.close(id);
    return connections;
  }

  const find = async (connectionId: string): Promise<Connection | null> => (await list()).find(({ id }) => id === connectionId) ?? ownEngines.find(connectionId);

  return {
    port: createRouter({ find, desks, infos, onResult }),
    connections: createConnections({ kept, list, find, ownEngines, desks, infos, statuses, onResult, listeners, live, permission, now, newId }),
    close: () => {
      for (const id of desks.open()) desks.close(id);
    },
  };
}
