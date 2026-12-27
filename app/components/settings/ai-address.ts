/** What the sheets say about an address while the learner types it. Pure. */
import { gateTargetOf } from '#app/lib/ai/model/gate-rpc';
import { DIALECTS, type ProviderId } from '#app/lib/ai/model/port';
import type { AiBrowser } from './ai-browser';
import type { Words } from './ai-connection-state';

export interface AddressAdvice {
  /** null: nothing to say, or nothing yet. */
  words: Words | null;
  /** The sentence is about something that does not work. */
  isWarning: boolean;
  /** It stands under the field of the key and not under the address. */
  isAboutKey: boolean;
  /** The text is wrong, not the browser. */
  isBad: boolean;
  /** For Connections.add. null: there is no button. */
  baseUrl: string | null;
  /** The name for "What you write here goes to". Only for https. */
  goesTo: string | null;
}

const SILENT: AddressAdvice = { words: null, isWarning: false, isAboutKey: false, isBad: false, baseUrl: null, goesTo: null };
const no = (key: string, more: Partial<AddressAdvice> = {}): AddressAdvice => ({ ...SILENT, words: { key }, isWarning: true, ...more });

/** "https:/", or "http://192.16": it can still become an address. */
function isUnfinished(text: string): boolean {
  if ('https://'.startsWith(text) || 'http://'.startsWith(text)) return true;
  const numbers = /^http:\/\/([\d.]+)$/u.exec(text)?.[1];
  return numbers !== undefined && !/^\d+(?:\.\d+){3}$/u.test(numbers);
}

/** Every one of these programs answers under "/v1". A learner copies the address without it. */
export function withApiPath(url: URL): string {
  return url.pathname === '/' ? url.origin + '/v1' : (url.origin + url.pathname).replace(/\/+$/u, '');
}

function parse(text: string): URL | null {
  const url = URL.canParse(text) ? new URL(text) : null;
  return url !== null && ['https:', 'http:'].includes(url.protocol) ? url : null;
}

type Reach = Pick<AiBrowser, 'reachesThisComputer' | 'reachesHomeNetwork'>;

function overHttp(url: URL, { hasKey, browser }: { hasKey: boolean; browser: Reach }): AddressAdvice {
  const target = gateTargetOf(url);
  if ('refused' in target) {
    if (target.refused === 'ipv6-loopback') return no('address.ipv6', { isBad: true });
    if (target.refused === 'public-http') return no('address.noHttps', { isBad: true });
    return no('address.notAnAddress', { isBad: true });
  }
  const baseUrl = withApiPath(url);
  if (target.kind === 'gate') {
    if (!browser.reachesThisComputer) return no('local.safari');
    return { ...SILENT, words: { key: 'address.thisComputer' }, baseUrl };
  }
  if (!browser.reachesHomeNetwork) return no('address.homeBrowser');
  if (hasKey) return no('address.homeKey', { isAboutKey: true });
  return { ...SILENT, words: { key: 'address.home' }, baseUrl };
}

export function adviseAddress({ typed, hasKey, browser }: { typed: string; hasKey: boolean; browser: Reach }): AddressAdvice {
  const text = typed.trim();
  if (isUnfinished(text)) return { ...SILENT, words: { key: 'address.hint' } };
  const url = parse(text);
  if (url === null) return no('address.notAnAddress', { isBad: true });
  if (url.protocol === 'http:') return overHttp(url, { hasKey, browser });
  if ('refused' in gateTargetOf(url)) return no('address.notAnAddress', { isBad: true });
  return { ...SILENT, baseUrl: withApiPath(url), goesTo: url.hostname };
}

// ───────────────────────── the programs of this computer ─────────────────────────

export type LocalProgram = Extract<ProviderId, 'ollama' | 'lmstudio' | 'llamacpp' | 'jan' | 'vllm' | 'custom'>;

export const LOCAL_PROGRAMS: readonly LocalProgram[] = ['ollama', 'lmstudio', 'llamacpp', 'jan', 'vllm', 'custom'];

/** The address that a program has after its installation, as the learner knows it. */
export function usualAddress(program: LocalProgram): string {
  const baseUrl = DIALECTS.find(({ provider }) => provider === program)?.baseUrl ?? null;
  return baseUrl === null ? '' : new URL(baseUrl).origin;
}

/** The one setting that lets this site in. */
export interface ProgramSetting {
  /** The sentence, as a key of the copy. */
  key: string;
  /** The line to copy. null: there is nothing to type. */
  line: string | null;
}

export function settingOf(program: LocalProgram, origin: string): ProgramSetting {
  switch (program) {
    case 'ollama':
      return { key: 'local.ollama', line: 'OLLAMA_ORIGINS=' + origin };
    case 'lmstudio':
      return { key: 'local.lmstudio', line: 'lms server start --cors' };
    case 'llamacpp':
      return { key: 'local.llamacpp', line: null };
    case 'jan':
      return { key: 'local.jan', line: null };
    case 'vllm':
      return { key: 'local.vllm', line: `--allowed-origins '["${origin}"]'` };
    case 'custom':
      return { key: 'local.otherHint', line: null };
  }
}

/** null: this text is no address of this computer. */
export function localBaseUrl(typed: string): string | null {
  const url = parse(typed.trim());
  if (url === null) return null;
  const target = gateTargetOf(url);
  return 'refused' in target || !target.target.startsWith('loopback:') ? null : withApiPath(url);
}
