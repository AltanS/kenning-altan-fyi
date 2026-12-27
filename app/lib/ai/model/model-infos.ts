/** The models of every connection of this page, with all that is known about them. The lists live as long as the page. */
import type { KvValues } from '#app/lib/store/ports';
import { infoOf, modelKey, type BundledModel } from './model-info';
import { dialectOf, type Connection, type ModelInfo, type ProviderId } from './port';

export type FindBundled = (model: { provider: ProviderId; id: string }) => BundledModel | null;

export interface ModelInfosDeps {
  readProbes: () => Promise<KvValues['aiProbes']>;
  findBundled: FindBundled;
}

export interface ModelInfos {
  /** Keeps what a check has read, and gives it back with the names and prices that the provider does not tell. */
  keep: (connection: Connection, listed: readonly ModelInfo[]) => Promise<ModelInfo[]>;
  /** null: no file of this device has that id. Any id of a provider may be typed, so there it is never null. */
  of: (connection: Connection, model: string) => Promise<ModelInfo | null>;
  /** The same, as if nobody had tested it: a new test starts from the best way of asking. */
  untested: (connection: Connection, model: string) => ModelInfo | null;
  /** How many models the last check on this page has listed. 0: there was none. */
  countOf: (connectionId: string) => number;
  forget: (connectionId: string) => void;
}

export function createModelInfos({ readProbes, findBundled }: ModelInfosDeps): ModelInfos {
  const lists = new Map<string, readonly ModelInfo[]>();

  function describe({ id: connectionId, provider, place }: Connection, { model, probes }: { model: string; probes: KvValues['aiProbes'] }): ModelInfo | null {
    const listed = lists.get(connectionId)?.find(({ id }) => id === model) ?? null;
    const bundled = findBundled({ provider, id: model });
    if (place === 'device' && listed === null && bundled === null) return null;
    return infoOf({ id: model, dialect: dialectOf(provider), place, listed, bundled, probe: probes[modelKey({ connectionId, model })] ?? null });
  }

  return {
    async keep(connection, listed) {
      lists.set(connection.id, listed);
      const probes = await readProbes();
      return listed.flatMap(({ id }) => describe(connection, { model: id, probes }) ?? []);
    },
    of: async (connection, model) => describe(connection, { model, probes: await readProbes() }),
    untested: (connection, model) => describe(connection, { model, probes: {} }),
    countOf: (connectionId) => lists.get(connectionId)?.length ?? 0,
    forget: (connectionId) => void lists.delete(connectionId),
  };
}
