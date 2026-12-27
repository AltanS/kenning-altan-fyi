/** The rows of the model files of this device: what is here, what is on its way, and what is offered. Pure. */
import type { Arriving, DownloadFault } from '#app/components/model/model-download';
import { DEVICE_MODELS, DEVICE_RULES, type DeviceModel, type DeviceOffer } from '#app/lib/ai/lm/device-models';
import type { PackState } from '#app/lib/packs/manifest';

export type OfferKind = 'first' | 'bigger' | 'try-memory' | 'try-phone';

export type DeviceRow =
  | { kind: 'here'; model: DeviceModel; newer: DeviceModel | null }
  /** It failed twice within ten minutes, so nothing starts it before a tap. */
  | { kind: 'stopped'; model: DeviceModel }
  | { kind: 'arriving'; model: DeviceModel; doneBytes: number; totalBytes: number; isPaused: boolean; fault: DownloadFault | null }
  /** Another tab downloads it. */
  | { kind: 'elsewhere'; model: DeviceModel }
  | { kind: 'offer'; model: DeviceModel; offer: OfferKind };

export interface DeviceFiles {
  /** By pack id. */
  states: ReadonlyMap<string, PackState>;
  /** The packs that our server has. A row of the table can be ahead of it. */
  listed: ReadonlySet<string>;
}

export interface DeviceRowsInput extends DeviceFiles {
  offers: readonly DeviceOffer[];
  /** The files that this device has stopped. */
  failed: readonly string[];
  arriving: Arriving | null;
}

const ABSENT: PackState = { state: 'absent' };

function rowOfFile(model: DeviceModel, input: DeviceRowsInput): Exclude<DeviceRow, { kind: 'offer' }> | null {
  const { states, listed, failed, arriving } = input;
  if (arriving?.packId === model.packId) return { kind: 'arriving', model, ...arriving };
  const state = states.get(model.packId) ?? ABSENT;
  switch (state.state) {
    case 'absent':
      return null;
    case 'downloading':
    case 'other-tab':
      return { kind: 'elsewhere', model };
    case 'paused':
      return { kind: 'arriving', model, doneBytes: state.received, totalBytes: state.total, isPaused: true, fault: null };
    case 'failed':
      if (state.failure === 'cancelled') return null;
      return { kind: 'arriving', model, doneBytes: state.received, totalBytes: model.bytes, isPaused: true, fault: state.failure };
    case 'ready': {
      if (failed.includes(model.packId)) return { kind: 'stopped', model };
      const next = DEVICE_MODELS.find(({ packId }) => packId === model.next && listed.has(packId));
      return { kind: 'here', model, newer: next ?? null };
    }
  }
}

function offerKind(kind: DeviceOffer['kind'], model: DeviceModel): OfferKind {
  if (kind !== 'try') return kind;
  return model.standing === 'try' ? 'try-phone' : 'try-memory';
}

export function deviceRows(input: DeviceRowsInput): DeviceRow[] {
  const files = DEVICE_MODELS.map((model) => rowOfFile(model, input)).filter((row) => row !== null);
  const taken = new Set(files.map(({ model }) => model.packId));
  const hasOne = files.some(({ kind }) => kind === 'here' || kind === 'stopped');
  const offers = input.offers.flatMap(({ packId, kind }): DeviceRow[] => {
    const model = DEVICE_MODELS.find((row) => row.packId === packId);
    if (model === undefined || taken.has(packId) || !input.listed.has(packId)) return [];
    const offer = offerKind(kind, model);
    // The app goes back to the small file when the big one does not start, so the small one comes first.
    return (offer === 'bigger' || offer === 'try-memory') && !hasOne ? [] : [{ kind: 'offer', model, offer }];
  });
  return [...files, ...offers];
}

/** The files that take room on the disk, half ones too. */
export function filesOnDisk(rows: readonly DeviceRow[]): DeviceModel[] {
  return rows.filter(({ kind }) => kind !== 'offer').map(({ model }) => model);
}

/** The files of which one has to go before this one comes. Empty: there is room. */
export function mustMakeRoom(rows: readonly DeviceRow[], wanted: DeviceModel): DeviceModel[] {
  const here = filesOnDisk(rows).filter(({ packId, next }) => packId !== wanted.packId && next !== wanted.packId);
  return here.length < DEVICE_RULES.onDisk ? [] : here;
}

/** The copy that says why a download stands still. */
export const FAULT_KEYS = {
  network: 'explain:settingsNetwork',
  hash: 'explain:settingsDamaged',
  'no-room': 'explain:settingsNoRoom',
  evicted: 'explain:settingsEvicted',
  'other-tab': 'explain:settingsOtherTab',
} as const satisfies Record<DownloadFault, string>;
