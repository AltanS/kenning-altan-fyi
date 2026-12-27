/**
 * The engines of this page as connections. Nobody has to add them: they are in the list for as long as they can answer
 * on this device. What a role uses is kept like every other connection, because the tutor reads the kept ones.
 */
import type { Desks } from './desks';
import type { KeptConnections } from './kept-connections';
import { connectionFrom } from './new-connection';
import type { Connection, ConnectionView, ProviderId } from './port';

const OWN = ['device', 'browser'] as const satisfies readonly ProviderId[];
type OwnProvider = (typeof OWN)[number];

/** They have one entry at most, so the name of the provider is the id. */
export function ownEngineOf(provider: ProviderId): OwnProvider | null {
  return OWN.find((own) => own === provider) ?? null;
}

const FRESH: ReadonlyMap<string, Connection> = new Map(OWN.map((provider) => [provider, connectionFrom({ provider }, { id: provider, addedAt: 0 })]));

export interface OwnEnginesDeps {
  kept: Pick<KeptConnections, 'list'>;
  desks: Pick<Desks, 'of'>;
}

export interface OwnEngines {
  /** Only the ones that can answer now. */
  views: () => Promise<ConnectionView[]>;
  /** Also one that nobody has kept, and one that cannot answer any more: whoever asks it hears why. */
  find: (connectionId: string) => Connection | null;
}

export function createOwnEngines({ kept, desks }: OwnEnginesDeps): OwnEngines {
  /** Always read anew: a file comes and goes without a check, and to look costs nothing. */
  async function viewOf(connection: Connection): Promise<ConnectionView[]> {
    const check = await desks.of(connection).check();
    if (!check.ok) return [];
    return [{ ...connection, status: { state: 'ready', account: null, isKeyKept: false, models: check.models.length } }];
  }

  return {
    async views() {
      const known = await kept.list();
      const engines = [...FRESH.values()].map((fresh) => known.find(({ provider }) => provider === fresh.provider) ?? fresh);
      return (await Promise.all(engines.map(viewOf))).flat();
    },
    find: (connectionId) => FRESH.get(connectionId) ?? null,
  };
}
