/** Which model the tutor has on this device. It reads values and the list of the port, and asks no model. */
import type { ModelPort } from '#app/lib/ai/model/port';
import { rowOf } from '#app/lib/ai/tutor/ask-table';
import type { TutorModel } from '#app/lib/ai/tutor/contracts';
import type { Kv } from '#app/lib/store/ports';

export interface TutorModelDeps {
  kv: Pick<Kv, 'get'>;
  port: Pick<ModelPort, 'info'>;
}

export async function readTutorModel({ kv, port }: TutorModelDeps): Promise<TutorModel | null> {
  const ref = (await kv.get('aiRoles'))?.tutor ?? null;
  if (ref === null) return null;
  const connection = (await kv.get('aiConnections'))?.find(({ id }) => id === ref.connectionId);
  const info = connection === undefined ? null : await port.info(ref);
  if (connection === undefined || info === null) return null;
  const { place, provider } = connection;
  const row = rowOf(ref.model, place);
  const chosen = (await kv.get('aiClass'))?.[ref.connectionId + ' ' + ref.model];
  return { ref, provider, place, label: info.name ?? ref.model, cls: chosen ?? row.cls, family: row.family };
}
