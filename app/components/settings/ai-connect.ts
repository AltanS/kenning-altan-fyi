/** The steps behind the buttons of "Add a connection". No React here, so the tests run them against a fake. */
import { z } from 'zod';

import { waitingQuestion } from '#app/components/model/waiting-question';
import { DEVICE_MODELS, modelIdOf } from '#app/lib/ai/lm/device-models';
import type { AiProblem, Connection, Connections, KeyCheck, ModelInfo, ProviderId } from '#app/lib/ai/model/port';
import type { SignInReturn } from '#app/lib/ai/model/sign-in';
import { OPENROUTER_DEFAULTS } from '#app/lib/own-course/maker-port';
import type { Kv } from '#app/lib/store/ports';
import type { AiServices } from './ai-services';

export interface Connected {
  connection: Connection;
  check: KeyCheck;
}

/** The provider took the key and will not work for it now. The row then says what to do, so the connection stays. */
const KEY_IS_GOOD: ReadonlySet<AiProblem> = new Set(['no-funds', 'opaque']);

/** `connectionId`: the one that gets a new key. Without it a provider that is there already is used again. */
export async function connectWithKey(
  connections: Connections,
  { provider, key, stay, connectionId = null }: { provider: ProviderId; key: string; stay: boolean; connectionId?: string | null },
): Promise<Connected> {
  const list = await connections.list();
  const known = list.find(({ id }) => id === connectionId) ?? list.find((one) => one.provider === provider);
  const connection = known ?? (await connections.add({ provider }));
  const check = await connections.giveKey(connection.id, key, { stay });
  // A wrong key leaves nothing behind: the learner is still in the sheet and types it again.
  if (!check.ok && known === undefined && !KEY_IS_GOOD.has(check.problem)) await connections.remove(connection.id);
  return { connection, check };
}

export interface AddressDraft {
  provider: ProviderId;
  baseUrl: string;
  /** "" where the server asks for none. */
  key: string;
  stay: boolean;
  /** The connection that this sheet has made or was opened for. Another address takes its place. */
  connectionId: string | null;
}

/** An address stays also when it does not answer: the next step of the learner is to allow it, or to start the server. */
export async function connectToAddress(connections: Connections, draft: AddressDraft): Promise<Connected> {
  const { provider, baseUrl, key, stay, connectionId } = draft;
  const list = await connections.list();
  const before = list.find(({ id }) => id === connectionId);
  const same = list.find((one) => one.provider === provider && one.baseUrl === baseUrl);
  const connection = same ?? (await connections.add({ provider, baseUrl }));
  if (before !== undefined && before.id !== connection.id) await connections.remove(before.id);
  const check = key === '' ? await connections.check(connection.id) : await connections.giveKey(connection.id, key, { stay });
  return { connection, check };
}

/** "Allow": the browser asks the learner, and the check then says what came of it. Call inside a tap. */
export async function allowAndCheck(connections: Connections, connection: Connection): Promise<Connected> {
  await connections.askPermission(connection.id);
  return { connection, check: await connections.check(connection.id) };
}

/** What a new connection does before the learner has chosen anything. */
export interface FirstModels {
  advanced: string;
  fast: string;
  tutor: string;
}

const OPENROUTER_FIRST: FirstModels = { ...OPENROUTER_DEFAULTS, tutor: OPENROUTER_DEFAULTS.advanced };

/** The best one first. A star stands for any ending, and of those the newest date wins. */
const MISTRAL_WISHES = {
  advanced: ['mistral-large-latest', 'mistral-medium-latest', 'mistral-large*', 'mistral-medium*'],
  fast: ['mistral-small-latest', 'ministral-8b-latest', 'mistral-small*'],
  tutor: ['mistral-medium-latest', 'mistral-small-latest'],
} as const satisfies Record<keyof FirstModels, readonly string[]>;

/** "mistral-large-2512" is of December 2025. 0: the id has no date. */
function dateOf(id: string): number {
  return Number(/-(\d{4})$/u.exec(id)?.[1] ?? 0);
}

function firstWish(ids: readonly string[], wishes: readonly string[]): string | null {
  for (const wish of wishes) {
    const start = wish.slice(0, -1);
    const [found] = wish.endsWith('*') ? ids.filter((id) => id.startsWith(start)).toSorted((a, b) => dateOf(b) - dateOf(a)) : ids.filter((id) => id === wish);
    if (found !== undefined) return found;
  }
  return null;
}

/** From the list that Mistral gave for this key, so every one of them is there to be asked. null: the list is empty. */
export function pickMistralDefaults(models: readonly Pick<ModelInfo, 'id'>[]): FirstModels | null {
  const ids = models.map(({ id }) => id);
  const advanced = firstWish(ids, MISTRAL_WISHES.advanced) ?? ids[0];
  if (advanced === undefined) return null;
  return { advanced, fast: firstWish(ids, MISTRAL_WISHES.fast) ?? advanced, tutor: firstWish(ids, MISTRAL_WISHES.tutor) ?? advanced };
}

/** null: the learner chooses the models of this provider by hand. */
export function firstModelsOf({ connection, check }: Connected): FirstModels | null {
  if (connection.provider === 'openrouter') return OPENROUTER_FIRST;
  if (connection.provider !== 'mistral' || !check.ok) return null;
  return pickMistralDefaults(check.models);
}

export interface FirstRolesInput {
  connectionId: string;
  isForTutor: boolean;
  /** Left out: the ones of OpenRouter. */
  models?: FirstModels;
}

/**
 * With OpenRouter or Mistral as the first connection the two models of a course are set, because it has them both. The
 * tutor is set only for a learner who came for one: nobody else has said that their questions may go there.
 */
export async function setFirstRoles(connections: Connections, { connectionId, isForTutor, models = OPENROUTER_FIRST }: FirstRolesInput): Promise<void> {
  const { tutor, fast, advanced } = await connections.roles();
  if (fast === null && advanced === null) {
    await connections.setRole('fast', { connectionId, model: models.fast });
    await connections.setRole('advanced', { connectionId, model: models.advanced });
  }
  if (tutor === null && isForTutor) await connections.setRole('tutor', { connectionId, model: models.tutor });
}

/** The class of a model that the learner knows better than we do. Without it the ask table decides. */
export async function keepClass(kv: Kv, { key, isCapable }: { key: string; isCapable: boolean }): Promise<void> {
  const { [key]: before, ...others } = (await kv.get('aiClass')) ?? {};
  if ((before === 'capable') === isCapable) return;
  await kv.set('aiClass', isCapable ? { ...others, [key]: 'capable' } : others);
}

/** The learner has chosen this file of the device, so it is the one that the device starts. */
export async function keepChosenFile(kv: Kv, model: string): Promise<void> {
  const file = DEVICE_MODELS.find((row) => modelIdOf(row) === model);
  if (file === undefined) throw new Error('No model file ' + model);
  const failed = (await kv.get('aiDeviceModel'))?.failed ?? [];
  await kv.set('aiDeviceModel', { chosen: file.packId, failed });
}

// ───────────────────────── the sign-in at OpenRouter ─────────────────────────

/** What this app must still know when the learner comes back. It travels as the draft of the sign-in. */
const tripSchema = z.object({
  connectionId: z.string(),
  /** The connection was made for this trip. When nothing comes of it, it goes. */
  isNew: z.boolean(),
  isForTutor: z.boolean(),
  /** See waiting-question.ts. */
  question: z.string().nullable(),
});
type Trip = z.infer<typeof tripSchema>;

const SETTINGS_PATH = '/settings';
export const AI_SECTION = '/settings#ai';

export async function leaveForSignIn(ai: AiServices, { stay, isForTutor }: { stay: boolean; isForTutor: boolean }): Promise<void> {
  const { connections } = ai;
  const known = (await connections.list()).find(({ provider }) => provider === 'openrouter');
  const { id: connectionId }: Pick<Connection, 'id'> = known ?? (await connections.add({ provider: 'openrouter' }));
  const trip: Trip = { connectionId, isNew: known === undefined, isForTutor, question: waitingQuestion.read() };
  const { origin, path } = ai.here();
  const back = path.startsWith(SETTINGS_PATH) ? AI_SECTION : path;
  ai.leave(await ai.startSignIn({ connectionId, origin, stay, back, draft: JSON.stringify(trip) }));
}

function readTrip(draft: string | null): Trip | null {
  if (draft === null) return null;
  return tripSchema.parse(JSON.parse(draft));
}

export type SignInEnd =
  | { state: 'connected' }
  /** The learner said no there, or loaded the page again. */
  | { state: 'stopped' }
  | { state: 'failed'; problem: AiProblem };

/** Where the learner was. Without a trip nobody knows, and then it is the AI section. */
export function wayBack(returned: SignInReturn | null): string {
  return returned === null || returned.draft === null ? AI_SECTION : returned.back;
}

async function dropNew(connections: Connections, trip: Trip | null): Promise<void> {
  if (trip === null || !trip.isNew) return;
  const isThere = (await connections.list()).some(({ id }) => id === trip.connectionId);
  if (isThere) await connections.remove(trip.connectionId);
}

/** The second half of the sign-in, on the page that OpenRouter leads back to. */
export async function endSignIn(connections: Connections, returned: SignInReturn): Promise<SignInEnd> {
  const trip = readTrip(returned.draft);
  if (trip !== null) waitingQuestion.keep(trip.question);
  const { answer, stay } = returned;
  if (answer === null) {
    await dropNew(connections, trip);
    return { state: 'stopped' };
  }
  const { connectionId, code, verifier } = answer;
  const check = await connections.finishSignIn(connectionId, { code, verifier }, { stay });
  if (!check.ok) {
    await dropNew(connections, trip);
    return { state: 'failed', problem: check.problem };
  }
  await setFirstRoles(connections, { connectionId, isForTutor: trip?.isForTutor ?? false });
  return { state: 'connected' };
}
