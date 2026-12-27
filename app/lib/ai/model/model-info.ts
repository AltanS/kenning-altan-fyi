/**
 * What is known about one model, put together from everybody who says something about it. Pure.
 *
 * THE ORDER, field by field: the test on this device, the list of the provider, our bundled list, and last what the
 * dialect starts with. A list says nothing about a field that it does not have, so the next one is asked.
 */
import { startingCaps } from './caps';
import { isLocal, type Dialect, type Effort, type ModelCaps, type ModelInfo, type ModelRef, type Place, type Price, type Probe, type SchemaLevel } from './port';

/** A model of our bundled list. null: that list does not say. */
export interface BundledModel {
  name: string | null;
  schema: SchemaLevel | null;
  effort: readonly Effort[] | null;
  contextTokens: number | null;
  maxOutputTokens: number | null;
  price: Price | null;
}

export interface KnownModel {
  id: string;
  dialect: Dialect;
  place: Place;
  /** From the last check of the connection. */
  listed: ModelInfo | null;
  bundled: BundledModel | null;
  probe: Probe | null;
}

/** The name of a model under `aiProbes` and `aiClass` of the device. */
export function modelKey({ connectionId, model }: ModelRef): string {
  return connectionId + ' ' + model;
}

/** A model that thinks although it was told "none" does not take that value. */
function effortsLeft(efforts: readonly Effort[], probe: Probe | null): readonly Effort[] {
  return probe?.thinkingOff === false ? efforts.filter((effort) => effort !== 'none') : efforts;
}

/** null: nobody says. A list that names the values of a model and has no "none" among them says yes. */
function alwaysThinks({ listed, bundled, probe }: KnownModel): boolean | null {
  if (probe !== null) return !probe.thinkingOff;
  if (listed?.capsFrom === 'provider' && listed.caps.alwaysThinks !== undefined) return listed.caps.alwaysThinks;
  if (bundled === null) return null;
  // It thinks, and the list does not know how to tell it to stop.
  if (bundled.effort === null) return true;
  return bundled.effort.length > 0 && !bundled.effort.includes('none');
}

function capsOf(known: KnownModel): ModelCaps {
  const { dialect, listed, bundled, probe } = known;
  const start = startingCaps(dialect);
  const told = listed?.capsFrom === 'provider' ? listed.caps : null;
  const thinks = alwaysThinks(known);
  return {
    ...(thinks === null ? null : { alwaysThinks: thinks }),
    ...(told?.takesTemperature === false ? { takesTemperature: false } : null),
    schema: probe?.schema ?? told?.schema ?? bundled?.schema ?? start.schema,
    effort: effortsLeft(told?.effort ?? bundled?.effort ?? start.effort, probe),
    canStream: probe?.streams ?? start.canStream,
    canStreamWithSchema: start.canStreamWithSchema,
    contextTokens: listed?.caps.contextTokens ?? bundled?.contextTokens ?? null,
    maxOutputTokens: listed?.caps.maxOutputTokens ?? bundled?.maxOutputTokens ?? null,
  };
}

function capsSource({ listed, bundled, probe }: KnownModel): ModelInfo['capsFrom'] {
  if (probe !== null) return 'probe';
  if (listed?.capsFrom === 'provider') return 'provider';
  return bundled === null ? 'default' : 'bundled';
}

function priceOf({ place, listed, bundled }: KnownModel): Pick<ModelInfo, 'price' | 'priceFrom'> {
  if (isLocal(place)) return { price: null, priceFrom: 'free' };
  if (listed !== null && listed.price !== null) return { price: listed.price, priceFrom: 'provider' };
  if (bundled !== null && bundled.price !== null) return { price: bundled.price, priceFrom: 'bundled' };
  return { price: null, priceFrom: 'unknown' };
}

export function infoOf(known: KnownModel): ModelInfo {
  const { langs } = known.dialect;
  const info: ModelInfo = { id: known.id, name: known.listed?.name ?? known.bundled?.name ?? null, caps: capsOf(known), capsFrom: capsSource(known), ...priceOf(known) };
  return langs === undefined ? info : { ...info, langs };
}
