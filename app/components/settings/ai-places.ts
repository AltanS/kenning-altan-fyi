/** "Where does it run?": what the sheet of a role offers as places, and the models that stand there already. Pure. */
import { modelIdOf } from '#app/lib/ai/lm/device-models';
import { plainId } from '#app/lib/ai/model/names';
import type { ConnectionView, ModelRef, Role, Roles } from '#app/lib/ai/model/port';
import type { DeviceRow } from './ai-device-model';
import { sharedFamily } from './ai-names';
import type { ListedModel, ModelOption } from './ai-models';

export interface PlaceChoice {
  /** 'device', 'browser', or the id of the connection. */
  key: string;
  /** null for the device and the browser before their first use. */
  connection: ConnectionView | null;
  /** The files of this device. null: the connection has to be asked. */
  files: readonly ListedModel[] | null;
}

function listedFile({ model }: Extract<DeviceRow, { kind: 'here' }>): ListedModel[] {
  const id = modelIdOf(model);
  return id === null ? [] : [{ id, name: null, price: null, priceFrom: 'free' }];
}

export interface PlacesInput {
  connections: readonly ConnectionView[];
  rows: readonly DeviceRow[];
  /** The browser brings a model of its own. */
  hasBrowserModel: boolean;
}

export function placeChoices({ connections, rows, hasBrowserModel }: PlacesInput): PlaceChoice[] {
  const own = (provider: 'device' | 'browser'): ConnectionView | null => connections.find((one) => one.provider === provider) ?? null;
  const files = rows.filter((row) => row.kind === 'here').flatMap(listedFile);
  const browser = own('browser');
  return [
    ...(files.length > 0 ? [{ key: 'device', connection: own('device'), files }] : []),
    ...(browser !== null || hasBrowserModel ? [{ key: 'browser', connection: browser, files: null }] : []),
    ...elsewhere(connections).map((connection) => ({ key: connection.id, connection, files: null })),
  ];
}

/** The connections that have a row of their own in Settings. */
export function elsewhere(connections: readonly ConnectionView[]): ConnectionView[] {
  return connections.filter(({ provider }) => provider !== 'device' && provider !== 'browser');
}

/** The model that stands chosen before the learner picks one. null: they have to. */
export function firstChoice(options: readonly ModelOption[], { current, place }: { current: ModelRef | null; place: PlaceChoice }): string | null {
  if (current !== null && place.connection?.id === current.connectionId) {
    return options.find(({ model }) => model.id === current.model)?.model.id ?? null;
  }
  const tested = options.find(({ isTested }) => isTested);
  if (tested !== undefined) return tested.model.id;
  return options.length === 1 ? (options[0]?.model.id ?? null) : null;
}

export type CourseHint = { kind: 'same-model' } | { kind: 'same-family'; family: string } | null;

/** The two models of a course check each other, so they should not be the same or come from one family. */
export function courseHint(role: Role, { model, place, roles, connections }: { model: string; place: ConnectionView['place']; roles: Roles; connections: readonly ConnectionView[] }): CourseHint {
  if (role === 'tutor') return null;
  const other = role === 'fast' ? roles.advanced : roles.fast;
  const otherPlace = connections.find(({ id }) => id === other?.connectionId)?.place;
  if (other === null || otherPlace === undefined) return null;
  if (plainId(other.model) === plainId(model)) return { kind: 'same-model' };
  const family = sharedFamily({ model, place }, { model: other.model, place: otherPlace });
  return family === null ? null : { kind: 'same-family', family };
}
