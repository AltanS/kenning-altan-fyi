/**
 * What answers for each connection of this page: its gate, or an engine that runs in the page itself. A gate starts at
 * the first call that needs it, so a list of connections starts none.
 */
import { hasGate, type GatedConnection, type GateLink } from './gate-link';
import type { GateState } from './gate-rpc';
import type { AskRequest, AskResult, Connection, KeyCheck, ModelInfo } from './port';

export interface Desk {
  /** Reads which models are there. It costs nothing. */
  check: () => Promise<KeyCheck>;
  ask: (info: ModelInfo, request: AskRequest) => Promise<AskResult>;
}

/**
 * The engines of this page. They have no key and no address, so no gate. Their `check` is read for every list of
 * connections and before every question: it asks nobody, starts nothing, and is `ok` only when a model can answer now.
 */
export interface PageEngines {
  device: Desk;
  browser: Desk;
}

export interface DesksDeps {
  linkGate: (connection: GatedConnection) => GateLink;
  engines: PageEngines;
  onGateState: (connectionId: string, state: GateState | null) => void;
}

export interface Desks {
  of: (connection: Connection) => Desk;
  /** null: a connection that can never hold a key. That is an engine of this page, and a door. */
  keyGateOf: (connection: Connection) => GateLink | null;
  /** Does not start one. */
  stateOf: (connectionId: string) => GateState | null;
  /** The ids that have a gate now. */
  open: () => string[];
  /** A key that is only in memory goes with it. */
  close: (connectionId: string) => void;
}

export function createDesks({ linkGate, engines, onGateState }: DesksDeps): Desks {
  const gates = new Map<string, GateLink>();

  function gateOf(connection: GatedConnection): GateLink {
    const known = gates.get(connection.id);
    if (known !== undefined) return known;
    const gate = linkGate(connection);
    gates.set(connection.id, gate);
    gate.subscribe(() => onGateState(connection.id, gate.state()));
    return gate;
  }

  return {
    of(connection) {
      if (hasGate(connection)) return gateOf(connection);
      if (connection.provider === 'device') return engines.device;
      if (connection.provider === 'browser') return engines.browser;
      throw new Error('Nothing answers for ' + connection.provider);
    },
    keyGateOf: (connection) => (hasGate(connection) && connection.place !== 'home-network' ? gateOf(connection) : null),
    stateOf: (connectionId) => gates.get(connectionId)?.state() ?? null,
    open: () => [...gates.keys()],
    close(connectionId) {
      const gate = gates.get(connectionId);
      gates.delete(connectionId);
      gate?.stop();
    },
  };
}
