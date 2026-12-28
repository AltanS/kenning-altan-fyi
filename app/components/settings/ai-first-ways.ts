/** Which ways lead a learner without a tutor to their first answer, the best one first. Pure. */
import { DEVICE_MODELS, type DeviceModel } from '#app/lib/ai/lm/device-models';
import type { ConnectionView, ModelRef } from '#app/lib/ai/model/port';
import { isPrimaryCloud } from './ai-connection-state';
import type { AiState } from './use-ai-state';
import type { AiDevice } from './use-ai-device';

export type FirstWay =
  /** An account that writes courses already: one tap. */
  | { kind: 'have'; ref: ModelRef; connection: ConnectionView }
  | { kind: 'device'; model: DeviceModel }
  /** An account at OpenRouter or at Mistral. */
  | { kind: 'account' }
  | { kind: 'own' };

/** The learner has to do something first, so this is no one-tap way. */
function isBroken({ status }: ConnectionView): boolean {
  return status.state === 'needs-key' || (status.state === 'problem' && status.problem !== 'offline');
}

function haveWay({ connections, roles }: AiState): FirstWay[] {
  const ref = roles.advanced ?? roles.fast;
  const connection = connections.find(({ id }) => id === ref?.connectionId);
  if (ref === null || connection === undefined || connection.place !== 'cloud' || isBroken(connection)) return [];
  return [{ kind: 'have', ref, connection }];
}

function deviceWay({ rows }: Pick<AiDevice, 'rows'>): FirstWay[] {
  const offer = rows.find((row) => row.kind === 'offer' && row.offer === 'first');
  const model = DEVICE_MODELS.find(({ packId }) => packId === offer?.model.packId);
  return model === undefined ? [] : [{ kind: 'device', model }];
}

export function firstWays(state: AiState, device: Pick<AiDevice, 'rows'>): FirstWay[] {
  const have = haveWay(state);
  // The models of an account that is there already are behind "own", so nobody needs a second one.
  const hasAccount = state.connections.some((one) => isPrimaryCloud(one) && !isBroken(one));
  const account: FirstWay[] = hasAccount ? [] : [{ kind: 'account' }];
  return [...have, ...deviceWay(device), ...(have.length > 0 ? [] : account), { kind: 'own' }];
}
