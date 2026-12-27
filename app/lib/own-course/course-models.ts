/** The two models that this device writes courses with, and what the screens say about them. */
import { isLocal, type ConnectionView, type ModelRef, type Place, type ProviderId, type Roles } from '#app/lib/ai/model/port';
import { whereOf, type WhereKey } from '#app/lib/ai/tutor/contracts';
import type { KvValues } from '#app/lib/store/ports';
import { guessMinutes, windowTokens, type Prices } from './estimate';
import { factsAbout, isSameModel, knownPrice, refName, type ModelFacts, type PageModels } from './model-facts';
import { companyOf, providerName } from './model-names';
import type { MakerModels, MakerTier } from './run';

/** 'needs-key': the key was only in memory and went with the last tab. 'none': no model is set, or its connection is gone. */
export type Reach = 'ready' | 'needs-key' | 'none';

export interface CourseModels {
  /** null: neither role is set. */
  chosen: MakerModels | null;
  limitUsd: number;
  connections: readonly ConnectionView[];
  reach: Reach;
  /** null: the connection is gone. */
  facts: Record<MakerTier, ModelFacts | null>;
  /** Tokens per second, as "Test" measured them. */
  speeds: Record<MakerTier, number | null>;
}

/** What the device keeps beside the connections. */
export interface KeptValues {
  limitUsd: number;
  probes: KvValues['aiProbes'];
  classes: KvValues['aiClass'];
}

/** One model can do both jobs, and the screen says so (`isOneModel`). */
export function chooseModels({ advanced, fast }: Roles): MakerModels | null {
  const writer = advanced ?? fast;
  return writer === null ? null : { advanced: writer, fast: fast ?? writer };
}

export function connectionOf({ connectionId }: ModelRef, connections: readonly ConnectionView[]): ConnectionView | null {
  return connections.find(({ id }) => id === connectionId) ?? null;
}

/** Whether a question can go out now. A connection that nobody has checked yet, or that failed before, may work. */
export function reachOf(chosen: MakerModels | null, connections: readonly ConnectionView[]): Reach {
  if (chosen === null) return 'none';
  const found = [connectionOf(chosen.advanced, connections), connectionOf(chosen.fast, connections)];
  if (found.includes(null)) return 'none';
  return found.some((connection) => connection?.status.state === 'needs-key') ? 'needs-key' : 'ready';
}

export async function readCourseModels(layer: PageModels, { limitUsd, probes, classes }: KeptValues): Promise<CourseModels> {
  const [connections, roles] = await Promise.all([layer.connections.list(), layer.connections.roles()]);
  const chosen = chooseModels(roles);
  const factsOf = async (ref: ModelRef | null): Promise<ModelFacts | null> => (ref === null ? null : factsAbout({ ...layer, classes, ref }));
  const speedOf = (ref: ModelRef | null): number | null => (ref === null ? null : (probes[refName(ref)]?.tokensPerSecond ?? null));
  const [advanced, fast] = [chosen?.advanced ?? null, chosen?.fast ?? null];
  const [writer, checker] = await Promise.all([factsOf(advanced), factsOf(fast)]);
  return {
    chosen,
    limitUsd,
    connections,
    reach: reachOf(chosen, connections),
    facts: { advanced: writer, fast: checker },
    speeds: { advanced: speedOf(advanced), fast: speedOf(fast) },
  };
}

export function isOneModel({ chosen }: Pick<CourseModels, 'chosen'>): boolean {
  return chosen !== null && isSameModel(chosen.advanced, chosen.fast);
}

export function pricesOf({ facts }: Pick<CourseModels, 'facts'>): Prices {
  return { advanced: knownPrice(facts.advanced), fast: knownPrice(facts.fast) };
}

/** Neither model costs money. */
export function isFree({ facts }: Pick<CourseModels, 'facts'>): boolean {
  return facts.advanced?.info?.priceFrom === 'free' && facts.fast?.info?.priceFrom === 'free';
}

const HERE: ReadonlySet<Place> = new Set(['device', 'browser', 'this-computer']);

export interface SmallWriter {
  /** null: it costs money, nobody has measured its speed, or a model does not run on this device. */
  minutes: number | null;
}

/** What to say before a small model writes. null: the writer is no small one. */
export function smallWriterOf({ facts, speeds }: Pick<CourseModels, 'facts' | 'speeds'>, parts: number): SmallWriter | null {
  const { advanced, fast } = facts;
  if (advanced?.cls !== 'small') return null;
  const isHere = isFree({ facts }) && HERE.has(advanced.place) && fast !== null && HERE.has(fast.place);
  return { minutes: isHere ? guessMinutes({ speeds, parts, writer: 'small' }) : null };
}

export interface WindowNote {
  /** What one part needs. */
  tokens: number;
  /** What the model takes, where we know it. */
  has: number | null;
}

/** null: a part fits, or it runs where we cannot say and the learner cannot change it. */
export function windowNoteOf({ facts: { advanced } }: Pick<CourseModels, 'facts'>): WindowNote | null {
  if (advanced === null) return null;
  const tokens = windowTokens(advanced.cls);
  const has = advanced.info?.caps.contextTokens ?? null;
  if (has !== null) return has < tokens ? { tokens, has } : null;
  // A local server cuts a long question without a word, so the learner has to look.
  return advanced.place === 'this-computer' || advanced.place === 'home-network' ? { tokens, has } : null;
}

/** The name of a connection in a sentence: "OpenRouter", "Ollama", or the host of an address that somebody typed. */
export function connectionName({ provider, baseUrl, label }: Pick<ConnectionView, 'provider' | 'baseUrl' | 'label'>): string {
  const name = providerName(provider);
  if (name !== null) return name;
  return baseUrl === null ? label : new URL(baseUrl).host;
}

/** Everybody who reads what goes to this model: at OpenRouter also the company of the model. */
export function readersOf(connection: ConnectionView, { model }: ModelRef): string[] {
  const company = connection.provider === 'openrouter' ? companyOf(model) : null;
  return company === null ? [connectionName(connection)] : [connectionName(connection), company];
}

/** From here to far away. */
const HOME_KEYS: readonly WhereKey[] = ['where.on-device', 'where.in-browser', 'where.on-computer', 'where.on-network'];

/** Where a wish goes. 'home': the sentence of the tutor about such a place, for the one that is farther away. */
export type WishRoute = { way: 'away'; names: string[] } | { way: 'home'; key: WhereKey; names: string[] };

export function wishRouteOf({ advanced, fast }: MakerModels, connections: readonly ConnectionView[]): WishRoute | null {
  const away = new Set<string>();
  const home = new Set<string>();
  let farthest = -1;
  for (const ref of [advanced, fast]) {
    const connection = connectionOf(ref, connections);
    if (connection === null) return null;
    if (!isLocal(connection.place)) {
      for (const name of readersOf(connection, ref)) away.add(name);
      continue;
    }
    const line = whereOf({ place: connection.place, name: connectionName(connection), maker: null });
    farthest = Math.max(farthest, HOME_KEYS.indexOf(line.key));
    for (const name of line.names) home.add(name);
  }
  if (away.size > 0) return { way: 'away', names: [...away] };
  const key = HOME_KEYS[farthest];
  return key === undefined ? null : { way: 'home', key, names: [...home] };
}

/** Where a learner adds money. A provider that is not here has no such page that we know. */
const FUNDS: ReadonlyMap<ProviderId, string> = new Map<ProviderId, string>([
  ['openrouter', 'https://openrouter.ai/settings/credits'],
  ['anthropic', 'https://platform.claude.com/settings/billing'],
  ['openai', 'https://platform.openai.com/settings/organization/billing/overview'],
  ['google', 'https://aistudio.google.com/usage'],
  ['mistral', 'https://admin.mistral.ai/organization/billing'],
]);

export function fundsPage({ provider }: Pick<ConnectionView, 'provider'>): string | null {
  return FUNDS.get(provider) ?? null;
}

/** Nothing has to be connected again after this tab is closed. */
export function staysConnected({ advanced, fast }: MakerModels, connections: readonly ConnectionView[]): boolean {
  return [advanced, fast].every((ref) => {
    const connection = connectionOf(ref, connections);
    if (connection === null) return false;
    return isLocal(connection.place) || (connection.status.state === 'ready' && connection.status.isKeyKept);
  });
}

/** OpenRouter says of a key whether it has a limit. The limit of a course is only what this app keeps to. */
export function hasKeyWithoutLimit({ advanced, fast }: MakerModels, connections: readonly ConnectionView[]): boolean {
  return [advanced, fast].some((ref) => {
    const status = connectionOf(ref, connections)?.status;
    return status?.state === 'ready' && status.account !== null && status.account.limitUsd === null;
  });
}

/** What is left on the key, where the provider says it. */
export function leftUsdOf(connection: ConnectionView | null): number | null {
  return connection?.status.state === 'ready' ? (connection.status.account?.leftUsd ?? null) : null;
}

/** The engine of the device waits while its tab is hidden, so such a course needs the tab in sight. */
export function usesDeviceEngine({ advanced, fast }: MakerModels, connections: readonly ConnectionView[]): boolean {
  return [advanced, fast].some((ref) => connectionOf(ref, connections)?.place === 'device');
}
