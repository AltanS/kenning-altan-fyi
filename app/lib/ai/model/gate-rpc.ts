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
 * Base: research/providers-2026-12.md sections 6 and 7. tests/unit/shell/gate-policy.test.ts runs one list of targets
 * against this file, against the header of the server and against the service worker.
 */
import type { AccountFacts, AiProblem, AskRequest, AskResult, KeyCheck, ModelInfo, ProviderId } from './port';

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

/**
 * ONE TABLE, TWO READERS. A row is the pattern of a whole target, and what a policy may then reach ("$1" is the
 * first group). public/sw.js gets the rows as text (RULES_FOR_SERVICE_WORKER) and reads them with the same two
 * calls, so the two cannot say different things about a target.
 */
export type TargetRule = readonly [pattern: string, sources: string];

/** Lower case letters, digits and hyphens. No "*", no space, no quote, no ";" and no ",": each would change a policy. */
const LABEL = '[a-z0-9](?:[a-z0-9-]*[a-z0-9])?';
const HOST = `${LABEL}(?:\\.${LABEL})*`;
/** 10 to 65535. */
const PORT = '(?:[1-9]\\d{1,3}|[1-5]\\d{4}|6[0-4]\\d{3}|65[0-4]\\d{2}|655[0-2]\\d|6553[0-5])';
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1'];
/** Stands before a host: it is not loopback, which has a target of its own, and it is no longer than a name can be. */
const AHEAD = '(?!(?:localhost|127\\.0\\.0\\.1)(?::|$))(?=[^:]{1,253}(?::|$))';
const BYTE = '\\d{1,3}';
const PRIVATE_V4 = `(?:10\\.${BYTE}|192\\.168|172\\.(?:1[6-9]|2\\d|3[01])|169\\.254|100\\.(?:6[4-9]|[7-9]\\d|1[01]\\d|12[0-7]))\\.${BYTE}\\.${BYTE}`;
/** A name of one label, or a name that only a home network resolves. */
const PRIVATE_NAME = `${LABEL}|(?:${LABEL}\\.)+(?:local|lan|home\\.arpa|internal)`;

const LOOPBACK_RULE: TargetRule = [`^loopback:(${PORT})$`, LOOPBACK_HOSTS.map((host) => `http://${host}:$1`).join(' ')];

const GATE_RULES: readonly TargetRule[] = [
  ...Object.entries(FIXED_TARGETS).map(([name, origin]): TargetRule => [`^${name}$`, origin]),
  LOOPBACK_RULE,
  [`^(https://${AHEAD}${HOST}(?::${PORT})?)$`, '$1'],
];

/**
 * Plain http to a private host, or a loopback target. A door for loopback is a second way to the question of the
 * browser about local servers. Chrome 156 and 159 and Firefox 154 show it for a gate too (docs/browser-checks.md).
 */
const DOOR_RULES: readonly TargetRule[] = [LOOPBACK_RULE, [`^(http://${AHEAD}(?:${PRIVATE_V4}|${PRIVATE_NAME})(?::${PORT})?)$`, '$1']];

function sourcesOf(rules: readonly TargetRule[], target: string): string | null {
  const rule = rules.find(([pattern]) => new RegExp(pattern).test(target));
  return rule === undefined ? null : target.replace(new RegExp(rule[0]), rule[1]);
}

/** Stands in a policy for the sources of a target. */
const SOURCES = '{sources}';
/** It loads no engine, so it gets no WebAssembly and no blob worker. */
const GATE_POLICY = `default-src 'none'; script-src 'self'; connect-src ${SOURCES}`;
/** It may be framed by our own pages only. */
const DOOR_POLICY = `${GATE_POLICY}; frame-ancestors 'self'; base-uri 'none'; form-action 'none'`;

function policyOf({ policy, rules, target }: { policy: string; rules: readonly TargetRule[]; target: string }): string | null {
  const sources = sourcesOf(rules, target);
  return sources === null ? null : policy.replace(SOURCES, sources);
}

/** The connect-src sources of a gate. null: no gate may be started with this target. */
export function gateSources(target: string): string[] | null {
  return sourcesOf(GATE_RULES, target)?.split(' ') ?? null;
}

/** The connect-src sources of a door. */
export function doorSources(target: string): string[] | null {
  return sourcesOf(DOOR_RULES, target)?.split(' ') ?? null;
}

/** The whole policy of the worker file. */
export function gatePolicy(target: string): string | null {
  return policyOf({ policy: GATE_POLICY, rules: GATE_RULES, target });
}

/** The whole policy of the door document. */
export function doorPolicy(target: string): string | null {
  return policyOf({ policy: DOOR_POLICY, rules: DOOR_RULES, target });
}

/** A private IPv4 address, a name of one label, or a name that only a home network resolves. */
export function isPrivateHost(host: string): boolean {
  return new RegExp(`^${AHEAD}(?:${PRIVATE_V4}|${PRIVATE_NAME})$`).test(host);
}

/** The course maker asks nothing of any network. It reaches models through a port to the page. */
export const MAKER_POLICY = ["default-src 'none'", "script-src 'self'"].join('; ');

export const GATE_PARAM = 'to';
export const DOOR_PATH = '/door';
/** The name of the built file of app/lib/ai/model/gate.worker.ts. */
export const GATE_FILE = /(?:^|[/\\])gate\.worker-[\w-]+\.js$/;

/** The first message of a door to its page. The port for everything else comes with it. */
export const DOOR_READY = 'door-ready';

/** What public/sw.js needs of this file. scripts/after-build.ts writes it there, because the worker imports nothing. */
export const RULES_FOR_SERVICE_WORKER = {
  param: GATE_PARAM,
  file: GATE_FILE.source,
  doorPath: DOOR_PATH,
  slot: SOURCES,
  gate: { rules: GATE_RULES, policy: GATE_POLICY },
  door: { rules: DOOR_RULES, policy: DOOR_POLICY },
};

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
  if (!new RegExp(`^${HOST}$`).test(hostname)) return { refused: 'bad-host' };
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
  /** 'info' and not only the id: how to ask follows from the caps of the model, and what it cost from its price. */
  | { type: 'ask'; id: number; info: ModelInfo; request: WireAsk }
  | { type: 'abort'; id: number };

/** A door takes these only. It is started without a key and there is no command that gives it one. */
export type DoorCommand = Extract<GateCommand, { type: 'open' | 'check' | 'ask' | 'abort' }>;

const DOOR_COMMANDS: readonly GateCommand['type'][] = ['open', 'check', 'ask', 'abort'] satisfies readonly DoorCommand['type'][];

export function isDoorCommand(command: GateCommand): command is DoorCommand {
  return DOOR_COMMANDS.includes(command.type);
}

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
