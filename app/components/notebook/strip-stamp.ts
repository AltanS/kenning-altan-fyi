import type { Stored } from '#app/lib/store/ports';

/** A row as `put` takes it. The store sets the stamp itself, and an old refusal says nothing about the new write. */
export function stripStamp<T extends { id: string }>(stored: Stored<T>): Omit<Stored<T>, 'lamport' | 'deviceId' | 'updatedAt' | 'deleted' | 'refused'> {
  const { lamport: _lamport, deviceId: _deviceId, updatedAt: _updatedAt, deleted: _deleted, refused: _refused, ...row } = stored;
  return row;
}
