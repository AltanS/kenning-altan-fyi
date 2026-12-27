/**
 * F4 CONTRACT 2 of 7.
 * Owner after the fan-out: GATES. server.ts, public/sw.js (through the build step) and the page read this one file.
 *
 * A GATE is the only thing that talks to a provider. One gate serves one connection, and its Content-Security-Policy
 * names the one address of that connection and nothing else. It holds the key. It has no other duty: the run of a
 * course and the talk of the tutor live elsewhere and reach a gate through ModelPort.
 *
 * A gate is a dedicated worker, started from ONE built file with the target in the address:
 *     /assets/gate.worker-<hash>.js?to=anthropic
 * A DOOR is the same code in a hidden frame of our own origin, for the one case a worker cannot do (Chrome blocks
 * plain http to the home network from a worker, report finding 1):
 *     /door?to=http://192.168.1.10:11434
 * A door takes no key, so no key is ever outside a worker.
 *
 * Base: research/providers-2026-12.md sections 6 and 7. Everything in "policy" below is pure and has no import,
 * because the service worker holds a copy of it (design/F4 2.5). tests/unit/shell/gate-policy.test.ts runs one
 * table of targets against this file, against the header of the server and against the worker's copy.
 */
import type { AccountFacts, AiProblem, AskRequest, AskResult, KeyCheck, ProviderId } from './port';

// ───────────────────────── targets ─────────────────────────

/** A cloud provider with a fixed address. A new one is a row here, a row in DIALECTS and nothing else. */
export const FIXED_TARGETS = {
  openrouter: 'https://openrouter.ai',
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com',
  google: 'https://generativelanguage.googleapis.com',
  mistral: 'https://api.mistral.ai',
} as const;

export type FixedTarget = keyof typeof FIXED_TARGETS;

/**
 * What stands behind "?to=".
 *   a name of FIXED_TARGETS      the gate may reach that one host
 *   "loopback:11434"             the gate may reach http://localhost:11434 and http://127.0.0.1:11434
 *   "https://host" or with port  the gate may reach that one origin (a typed address)
 *   "http://host" or with port   a DOOR only, and only for a private host (isPrivateHost)
 */
export type GateTarget = FixedTarget | `loopback:${number}` | `https://${string}` | `http://${string}`;

const PORT = /^[1-9]\d{1,4}$/;
/** Lower case letters, digits, dots and hyphens. No "*", no space, no quote, no ";" and no ",": each would change a policy. */
const HOST = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;
const PRIVATE_V4 = /^(?:10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+)$/;
const PRIVATE_NAME = /^[a-z0-9-]+$|\.(?:local|lan|home\.arpa|internal)$/;
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1'];

function portOk(port: string): boolean {
  return PORT.test(port) && Number(port) <= 65_535;
}

/** "host" or "host:port" in the only spelling a policy may carry. null for anything else. */
function hostAndPort(rest: string): { host: string; port: string | null } | null {
  const [host = '', port, ...more] = rest.split(':');
  if (more.length > 0 || !HOST.test(host)) return null;
  if (port !== undefined && !portOk(port)) return null;
  return { host, port: port ?? null };
}

/** A private IPv4 address, a name of one label, or a name that only a home network resolves. */
export function isPrivateHost(host: string): boolean {
  if (LOOPBACK_HOSTS.includes(host)) return false;
  return PRIVATE_V4.test(host) || (!/^\d+(?:\.\d+){3}$/.test(host) && PRIVATE_NAME.test(host));
}

function isFixedTarget(target: string): target is FixedTarget {
  return Object.hasOwn(FIXED_TARGETS, target);
}

/** The connect-src sources of a gate. null: no gate may be started with this target. */
export function gateSources(target: string): string[] | null {
  if (isFixedTarget(target)) return [FIXED_TARGETS[target]];
  if (target.startsWith('loopback:')) {
    const port = target.slice('loopback:'.length);
    return portOk(port) ? LOOPBACK_HOSTS.map((host) => 'http://' + host + ':' + port) : null;
  }
  if (!target.startsWith('https://')) return null;
  const parsed = hostAndPort(target.slice('https://'.length));
  if (parsed === null || LOOPBACK_HOSTS.includes(parsed.host)) return null;
  return [target];
}

/**
 * The connect-src sources of a door: plain http to a private host, or a loopback target. A door for loopback
 * exists for one thing: the browser shows its question about the local network to a page for certain, and to a
 * worker perhaps (design/F4 2.3). The gate does the work afterwards.
 */
export function doorSources(target: string): string[] | null {
  if (target.startsWith('loopback:')) return gateSources(target);
  if (!target.startsWith('http://')) return null;
  const parsed = hostAndPort(target.slice('http://'.length));
  return parsed !== null && isPrivateHost(parsed.host) ? [target] : null;
}

/** The whole policy of the worker file. It loads no engine, so it gets no WebAssembly and no blob worker. */
export function gatePolicy(target: string): string | null {
  const sources = gateSources(target);
  return sources === null ? null : ["default-src 'none'", "script-src 'self'", 'connect-src ' + sources.join(' ')].join('; ');
}

/** The whole policy of the door document. It may be framed by our own pages only. */
export function doorPolicy(target: string): string | null {
  const sources = doorSources(target);
  if (sources === null) return null;
  return ["default-src 'none'", "script-src 'self'", 'connect-src ' + sources.join(' '), "frame-ancestors 'self'", "base-uri 'none'", "form-action 'none'"].join('; ');
}

/** The course maker asks nothing of any network. It reaches models through a port to the page. */
export const MAKER_POLICY = ["default-src 'none'", "script-src 'self'"].join('; ');

export const GATE_PARAM = 'to';
export const DOOR_PATH = '/door';
/** The name of the built file of app/lib/ai/model/gate.worker.ts. */
export const GATE_FILE = /(?:^|[/\\])gate\.worker-[\w-]+\.js$/;

/** Whether a gate or a door may be started with this text. */
export function isGateTarget(text: string): text is GateTarget {
  return gateSources(text) !== null || doorSources(text) !== null;
}

/**
 * The target for an address that the learner typed, or the reason why it has none. Parse with the URL class first and
 * pass 'origin' and 'protocol' of the result. "[::1]" has no target: a policy cannot name it (report finding 4).
 */
export function gateTargetOf(url: { protocol: string; hostname: string; port: string; origin: string }): TypedTarget {
  const { protocol, hostname, port, origin } = url;
  if (hostname === '[::1]') return { refused: 'ipv6-loopback' };
  if (protocol === 'https:') return gateSources(origin) === null ? { refused: 'bad-host' } : asTarget(origin, 'gate');
  if (protocol !== 'http:') return { refused: 'not-http' };
  if (LOOPBACK_HOSTS.includes(hostname)) return asTarget('loopback:' + (port === '' ? '80' : port), 'gate');
  if (!HOST.test(hostname)) return { refused: 'bad-host' };
  return isPrivateHost(hostname) ? asTarget(origin, 'door') : { refused: 'public-http' };
}

export type TypedTarget = { target: GateTarget; kind: 'gate' | 'door' } | { refused: 'not-http' | 'ipv6-loopback' | 'public-http' | 'bad-host' };

function asTarget(target: string, kind: 'gate' | 'door'): TypedTarget {
  return isGateTarget(target) ? { target, kind } : { refused: 'bad-host' };
}

// ───────────────────────── messages ─────────────────────────

/** A question as it crosses a thread: no function and no signal. */
export type WireAsk = Omit<AskRequest, 'onDelta' | 'signal'> & { stream: boolean };

/**
 * Page to gate. THE KEY ONLY EVER GOES IN: no GateEvent has a field that could hold one, and
 * tests/unit/ai/gate-secrets.test.ts sends a marked key through every command and searches every event for it.
 */
export type GateCommand =
  /** First of all. 'database': the open database of the reader, where a kept key lies under keyName(). */
  | { type: 'open'; database: string; connectionId: string; provider: ProviderId; baseUrl: string }
  | { type: 'key'; key: string; stay: boolean }
  /** OpenRouter: the code of the sign-in with PKCE. */
  | { type: 'exchange'; code: string; verifier: string; stay: boolean }
  | { type: 'stay'; stay: boolean }
  /** Forget the key, in memory and on the device. */
  | { type: 'forget' }
  | { type: 'check'; id: number }
  | { type: 'ask'; id: number; model: string; request: WireAsk }
  | { type: 'abort'; id: number };

/** A door takes these only. It is started without a key and there is no command that gives it one. */
export type DoorCommand = Extract<GateCommand, { type: 'open' | 'check' | 'ask' | 'abort' }>;

export interface GateState {
  hasKey: boolean;
  /** The key is on this device and comes back in the next tab. */
  isKept: boolean;
  account: AccountFacts | null;
  problem: AiProblem | null;
}

export type GateEvent =
  | { type: 'state'; state: GateState }
  | { type: 'checked'; id: number; result: KeyCheck }
  | { type: 'delta'; id: number; text: string }
  | { type: 'answer'; id: number; result: AskResult };

// ───────────────────────── the key on the device ─────────────────────────

/**
 * Where a kept key lies in the kv table. NOT one of KvValues, and it must never be: export, sync and every
 * screen know only those. The value is KeptKey as JSON.
 */
export const KEY_PREFIX = 'aiKey:';

export function keyName(connectionId: string): string {
  return KEY_PREFIX + connectionId;
}

/** A gate uses a kept key only when 'target' is the target it was started with. */
export interface KeptKey {
  target: GateTarget;
  key: string;
}
