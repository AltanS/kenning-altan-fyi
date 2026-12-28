/**
 * Which translator answers a direction on this device, and why. The order is the
 * one of `createTranslator`: a ready engine first, then the browser's own.
 */
import type { EngineStatus } from '#app/lib/ai/contracts';

export type TranslatorReason =
  | 'browser-ready'
  | 'browser-not-loaded'
  | 'browser-needs-load'
  | 'no-browser-translator'
  | 'no-browser-pair'
  | 'nothing';

export type PackPresence = 'here' | 'missing' | 'unknown';

export interface PairStatuses {
  browser: EngineStatus;
  bergamot: EngineStatus;
  /** Whether the browser has a Translator API at all. */
  hasBrowserApi: boolean;
}

export interface PairChoice {
  translator: 'browser' | 'bergamot' | null;
  reason: TranslatorReason;
  pack: PackPresence;
  /** What is still to download for this direction. null when nothing is, or nobody knows. */
  packBytes: number | null;
}

function packPresence({ state }: EngineStatus): PackPresence {
  if (state === 'ready') return 'here';
  return state === 'unavailable' ? 'unknown' : 'missing';
}

function pick({ browser, bergamot, hasBrowserApi }: PairStatuses): Pick<PairChoice, 'translator' | 'reason'> {
  const whyNotBrowser = hasBrowserApi ? 'no-browser-pair' : 'no-browser-translator';
  if (browser.state === 'ready') return { translator: 'browser', reason: 'browser-ready' };
  if (bergamot.state === 'ready') {
    return { translator: 'bergamot', reason: browser.state === 'unavailable' ? whyNotBrowser : 'browser-not-loaded' };
  }
  if (browser.state !== 'unavailable') return { translator: 'browser', reason: 'browser-needs-load' };
  if (bergamot.state !== 'unavailable') return { translator: 'bergamot', reason: whyNotBrowser };
  return { translator: null, reason: 'nothing' };
}

export function choosePair(statuses: PairStatuses): PairChoice {
  const pack = packPresence(statuses.bergamot);
  return { ...pick(statuses), pack, packBytes: pack === 'missing' ? (statuses.bergamot.bytes ?? null) : null };
}

/** Whether a translator for the pair answers without getting anything first. */
export function isInstalled({ reason, pack }: Pick<PairChoice, 'reason' | 'pack'>): boolean {
  return reason === 'browser-ready' || pack === 'here';
}
