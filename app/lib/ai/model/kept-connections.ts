/** The connections and roles in the values of this device. One change after the other, so that none is lost. */
import type { Kv, KvValues } from '#app/lib/store/ports';
import { modelKey } from './model-info';
import type { Connection, ModelRef, Probe, Role, Roles } from './port';

const NO_ROLES: Roles = { tutor: null, fast: null, advanced: null };

export interface KeptConnections {
  list: () => Promise<Connection[]>;
  /** The one that was there already when it leads to the same place. */
  add: (connection: Connection) => Promise<Connection>;
  /** With the roles that used it, and with what is known about its models. */
  remove: (connectionId: string) => Promise<void>;
  roles: () => Promise<Roles>;
  setRole: (role: Role, ref: ModelRef | null) => Promise<void>;
  probes: () => Promise<KvValues['aiProbes']>;
  keepProbe: (ref: ModelRef, probe: Probe) => Promise<void>;
  stay: () => Promise<boolean>;
  setStay: (stay: boolean) => Promise<void>;
  /** The pack ids of the model files that broke twice on this device. */
  stoppedFiles: () => Promise<readonly string[]>;
  stopFile: (packId: string) => Promise<void>;
  /** Every role of one model file goes to another one. */
  moveRoles: (models: { from: string; to: string }) => Promise<void>;
}

export function keepConnections(kv: Kv): KeptConnections {
  let last: Promise<void> = Promise.resolve();

  function inTurn<Result>(change: () => Promise<Result>): Promise<Result> {
    const turn = last.then(change);
    // One change that failed does not stop the next one. Whoever asked for it hears of it.
    last = turn.then(
      () => undefined,
      () => undefined,
    );
    return turn;
  }

  const list = async (): Promise<Connection[]> => (await kv.get('aiConnections')) ?? [];
  const roles = async (): Promise<Roles> => (await kv.get('aiRoles')) ?? NO_ROLES;
  const probes = async (): Promise<KvValues['aiProbes']> => (await kv.get('aiProbes')) ?? {};

  const deviceModel = async (): Promise<KvValues['aiDeviceModel']> => (await kv.get('aiDeviceModel')) ?? { chosen: null, failed: [] };

  async function dropRoles(connectionId: string): Promise<void> {
    const left = (ref: ModelRef | null): ModelRef | null => (ref?.connectionId === connectionId ? null : ref);
    const { tutor, fast, advanced } = await roles();
    await kv.set('aiRoles', { tutor: left(tutor), fast: left(fast), advanced: left(advanced) });
  }

  async function dropFacts(connectionId: string): Promise<void> {
    const start = modelKey({ connectionId, model: '' });
    const classes = (await kv.get('aiClass')) ?? {};
    await kv.set('aiProbes', Object.fromEntries(Object.entries(await probes()).filter(([key]) => !key.startsWith(start))));
    await kv.set('aiClass', Object.fromEntries(Object.entries(classes).filter(([key]) => !key.startsWith(start))));
  }

  return {
    list,
    roles,
    probes,
    add: (connection) =>
      inTurn(async () => {
        const before = await list();
        const same = before.find(({ provider, baseUrl }) => provider === connection.provider && baseUrl === connection.baseUrl);
        if (same !== undefined) return same;
        await kv.set('aiConnections', [...before, connection]);
        return connection;
      }),
    remove: (connectionId) =>
      inTurn(async () => {
        await dropRoles(connectionId);
        await dropFacts(connectionId);
        await kv.set('aiConnections', (await list()).filter(({ id }) => id !== connectionId));
      }),
    setRole: (role, ref) => inTurn(async () => kv.set('aiRoles', { ...(await roles()), [role]: ref })),
    keepProbe: (ref, probe) => inTurn(async () => kv.set('aiProbes', { ...(await probes()), [modelKey(ref)]: probe })),
    stay: async () => (await kv.get('aiStay')) ?? true,
    setStay: (stay) => inTurn(() => kv.set('aiStay', stay)),
    stoppedFiles: async () => (await deviceModel()).failed,
    stopFile: (packId) =>
      inTurn(async () => {
        const { chosen, failed } = await deviceModel();
        await kv.set('aiDeviceModel', { chosen, failed: [...new Set([...failed, packId])] });
      }),
    moveRoles: ({ from, to }) =>
      inTurn(async () => {
        const moved = (ref: ModelRef | null): ModelRef | null => (ref?.model === from ? { ...ref, model: to } : ref);
        const { tutor, fast, advanced } = await roles();
        await kv.set('aiRoles', { tutor: moved(tutor), fast: moved(fast), advanced: moved(advanced) });
      }),
  };
}
