/** What a new or a removed model file changes: the connection "This device" and the roles that use it. */
import { DEVICE_MODELS, modelIdOf, pickInstalled, type DeviceModel } from '#app/lib/ai/lm/device-models';
import type { Connection, Connections, ModelRef, Role } from '#app/lib/ai/model/port';
import type { DevicePacks } from '#app/lib/packs/client';

export const ROLES: readonly Role[] = ['tutor', 'fast', 'advanced'];

interface Files {
  connections: Connections;
  packs: Pick<DevicePacks, 'state' | 'remove'>;
}

function idOf(model: DeviceModel): string {
  const id = modelIdOf(model);
  if (id === null) throw new Error('No pin for ' + model.packId);
  return id;
}

/** The connection of this device, made at its first use. */
export async function deviceConnection(connections: Connections): Promise<Connection> {
  const found = (await connections.list()).find(({ provider }) => provider === 'device');
  return found ?? connections.add({ provider: 'device' });
}

/** The roles that use one of these files take `next`, or stand empty with null. */
async function moveRoles({ connections, from, next }: { connections: Connections; from: { connectionId: string; ids: readonly string[] }; next: ModelRef | null }): Promise<void> {
  const roles = await connections.roles();
  for (const role of ROLES) {
    const ref = roles[role];
    if (ref !== null && ref.connectionId === from.connectionId && from.ids.includes(ref.model)) await connections.setRole(role, next);
  }
}

/**
 * A file has arrived. The tutor uses it, unless the learner has given the tutor to another place. A file that it takes
 * the place of goes.
 */
export async function takeInUse({ connections, packs }: Files, model: DeviceModel): Promise<void> {
  const { id: connectionId } = await deviceConnection(connections);
  const next = { connectionId, model: idOf(model) };
  const old = DEVICE_MODELS.filter((row) => row.next === model.packId);
  await moveRoles({ connections, from: { connectionId, ids: old.map(idOf) }, next });
  const { tutor } = await connections.roles();
  if (tutor === null || tutor.connectionId === connectionId) await connections.setRole('tutor', next);
  for (const { packId } of old) await packs.remove(packId);
}

async function isOnDisk({ packs }: Files, { packId }: DeviceModel): Promise<boolean> {
  return (await packs.state(packId)).state !== 'absent';
}

/** The other file takes over its roles. With the last file the connection goes too. */
async function leaveFile(connections: Connections, { model, others }: { model: DeviceModel; others: readonly DeviceModel[] }): Promise<void> {
  const connection = (await connections.list()).find(({ provider }) => provider === 'device');
  if (connection === undefined) return;
  const { id: connectionId } = connection;
  const left = pickInstalled({ installed: others.map(({ packId }) => packId), chosen: null, failed: [] });
  if (left === null) return connections.remove(connectionId);
  await moveRoles({ connections, from: { connectionId, ids: [idOf(model)] }, next: { connectionId, model: idOf(left) } });
}

export async function removeFile({ connections, packs }: Files, model: DeviceModel): Promise<void> {
  const others: DeviceModel[] = [];
  for (const row of DEVICE_MODELS) if (row !== model && (await isOnDisk({ connections, packs }, row))) others.push(row);
  // The roles go first: without its last file the device is not in the list any more, and they would stay behind.
  await leaveFile(connections, { model, others });
  // The model before its engine: an engine that is still needed cannot be removed.
  await packs.remove(model.packId);
  if (!others.some(({ enginePackId }) => enginePackId === model.enginePackId)) await packs.remove(model.enginePackId);
}
