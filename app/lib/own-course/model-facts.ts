/** What the maker has to know about a model that it asks: who is behind it, what it costs and how it is asked. */
import { rowOf, type ModelClass } from '#app/lib/ai/tutor/ask-table';
import { FREE_PRICE, type Connections, type ModelInfo, type ModelPort, type ModelRef, type Place, type Price, type ProviderId } from '#app/lib/ai/model/port';
import type { Lang } from '#app/lib/lang';
import type { KvValues } from '#app/lib/store/ports';
import type { KnownWord } from './forms/known-words';

export interface ModelFacts {
  /** null: the connection is there and does not have this model. */
  info: ModelInfo | null;
  provider: ProviderId;
  place: Place;
  cls: ModelClass;
}

/** The port of the page as the maker sees it. It tells more than `info`, because a course says who wrote it. */
export interface MakerPort {
  ask: ModelPort['ask'];
  /** null: the connection is gone. */
  about: (ref: ModelRef) => Promise<ModelFacts | null>;
  /** The word list of this device in one language. null while it is not here: then code knows fewer words, and nothing waits. */
  words: (lang: Lang) => Promise<KnownWord[] | null>;
}

/** The name of a model in a map, and under `aiProbes` and `aiClass` of the device. */
export function refName({ connectionId, model }: ModelRef): string {
  return `${connectionId} ${model}`;
}

export function isSameModel(one: ModelRef, other: ModelRef): boolean {
  return refName(one) === refName(other);
}

/** undefined: nobody knows the price. It is never shown as nothing. */
export function knownPrice(facts: ModelFacts | null | undefined): Price | undefined {
  const info = facts?.info ?? null;
  if (info?.priceFrom === 'free') return FREE_PRICE;
  return info?.price ?? undefined;
}

/** The model layer of the page: what is asked, and the connections and roles that the learner set. */
export interface PageModels {
  port: ModelPort;
  connections: Pick<Connections, 'list' | 'roles' | 'subscribe'>;
}

export interface FactsInput extends PageModels {
  /** What the learner said about a model that we do not know. */
  classes: KvValues['aiClass'];
  ref: ModelRef;
}

/** null: the connection of the model is gone. */
export async function factsAbout({ port, connections, classes, ref }: FactsInput): Promise<ModelFacts | null> {
  const [all, info] = await Promise.all([connections.list(), port.info(ref)]);
  const connection = all.find(({ id }) => id === ref.connectionId);
  if (connection === undefined) return null;
  const { provider, place } = connection;
  return { info, provider, place, cls: classes[refName(ref)] ?? rowOf(ref.model, place).cls };
}
