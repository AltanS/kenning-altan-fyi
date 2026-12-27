/**
 * What a gate, and a door, does with the commands of the page. It holds the key of one connection, and everything
 * that leaves for the provider goes through here.
 *
 * THE KEY ONLY EVER COMES IN. No event has a field for it, and no error of an adapter or of the store is passed on,
 * because its text could quote what was sent.
 */
import type { KeyStore } from '#app/lib/store/key-store';
import type { GateCommand, GateEvent, GateState } from './gate-rpc';
import { isDoorCommand } from './gate-rpc';
import { dialectOf, NO_USAGE, type AiProblem, type AskRequest, type AskResult, type Dialect, type KeyCheck } from './port';
import { exchangeCode } from './sign-in';

/** One protocol, spoken to one address. app/lib/ai/model/adapters/ has them. */
export interface Adapter {
  /** 'unreachable' for every request that got no answer. The host finds out why. */
  check: (signal: AbortSignal) => Promise<KeyCheck>;
  ask: (model: string, request: AskRequest) => Promise<AskResult>;
}

export type MakeAdapter = (input: { dialect: Dialect; baseUrl: string; key: string | null; send: typeof fetch }) => Adapter;

export interface GateHostPorts {
  emit: (event: GateEvent) => void;
  /** null in a door: a frame of our own origin is no place for a key, the page can read into it. */
  keysIn: ((database: string) => KeyStore) | null;
  makeAdapter: MakeAdapter;
  send: typeof fetch;
  whyNoAnswer: () => Promise<AiProblem>;
}

interface Opened {
  connectionId: string;
  dialect: Dialect;
  baseUrl: string;
  keys: KeyStore | null;
}

const FAILED: Extract<AskResult, { ok: false }> = { ok: false, problem: 'failed', usage: NO_USAGE, retryAfterMs: null, mayHaveRun: true };

export function createGateHost({ emit, keysIn, makeAdapter, send, whyNoAnswer }: GateHostPorts): (command: GateCommand) => void {
  let opened: Opened | null = null;
  let key: string | null = null;
  /** The provider has taken this key. A key that nobody has tried is never written to the device. */
  let isProven = false;
  let wantsToStay = false;
  let state: GateState = { hasKey: false, isKept: false, account: null, problem: null };
  let lastTurn: Promise<void> = Promise.resolve();
  const running = new Map<number, AbortController>();

  /** No Referer, no cookies and no copy in a cache, whatever an adapter forgets. */
  const quietly: typeof fetch = (input, init) => send(input, { ...init, referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store' });

  function say(change: Partial<GateState>): void {
    state = { ...state, ...change, hasKey: key !== null };
    emit({ type: 'state', state });
  }

  function theOpened(): Opened {
    if (opened === null) throw new Error('The first command is "open".');
    return opened;
  }

  /** What changes the key runs one after the other, and every question waits for it. */
  function inTurn(work: () => Promise<void>): Promise<void> {
    lastTurn = lastTurn.then(work).catch(() => say({ problem: 'failed' }));
    return lastTurn;
  }

  async function keepIfWanted(): Promise<void> {
    const { keys, connectionId } = theOpened();
    if (keys === null || key === null || !isProven || !wantsToStay) return;
    try {
      await keys.write(connectionId, key);
      // Nothing is written to a database that is left over, so the store is asked and not trusted.
      say({ isKept: (await keys.read(connectionId)) !== null });
    } catch {
      // Another tab has erased this device. The key works in this tab, and the state says that it is not kept.
      say({ isKept: false });
    }
  }

  async function takeKey(next: string | null, problem: AiProblem | null = null): Promise<void> {
    const { keys, connectionId } = theOpened();
    key = next;
    isProven = false;
    await keys?.forget(connectionId);
    say({ isKept: false, account: null, problem });
  }

  async function openWith({ database, connectionId, provider, baseUrl }: Extract<GateCommand, { type: 'open' }>): Promise<void> {
    const keys = keysIn?.(database) ?? null;
    opened = { connectionId, dialect: dialectOf(provider), baseUrl, keys };
    key = (await keys?.read(connectionId)) ?? null;
    isProven = key !== null;
    wantsToStay = key !== null;
    say({ isKept: key !== null });
  }

  async function exchange({ code, verifier, stay }: Extract<GateCommand, { type: 'exchange' }>): Promise<void> {
    const fresh = await exchangeCode(quietly, { code, verifier });
    if (fresh === null) {
      say({ problem: 'failed' });
      return;
    }
    wantsToStay = stay;
    await takeKey(fresh);
  }

  async function setStay(stay: boolean): Promise<void> {
    const { keys, connectionId } = theOpened();
    wantsToStay = stay;
    if (stay) return keepIfWanted();
    await keys?.forget(connectionId);
    say({ isKept: false });
  }

  function adapterWith(used: string | null): Adapter {
    const { dialect, baseUrl } = theOpened();
    return makeAdapter({ dialect, baseUrl, key: used, send: quietly });
  }

  function lacksKey(): boolean {
    const { auth } = theOpened().dialect;
    return key === null && (auth === 'bearer' || auth === 'x-api-key');
  }

  async function nameOf(problem: AiProblem, used: string | null): Promise<AiProblem> {
    if (problem === 'unreachable') return whyNoAnswer();
    // A local server that wants a key, and nobody has given one.
    return problem === 'key-rejected' && used === null ? 'needs-key' : problem;
  }

  /** A key that the provider ended goes, unless the learner has given another one since. */
  function dropIfRejected(problem: AiProblem, used: string | null): Promise<void> {
    return inTurn(async () => {
      if (problem === 'key-rejected' && key === used) await takeKey(null, problem);
    });
  }

  async function checkNow(signal: AbortSignal): Promise<KeyCheck> {
    if (lacksKey()) return { ok: false, problem: 'needs-key' };
    const used = key;
    const result = await adapterWith(used).check(signal);
    if (!result.ok) {
      const problem = await nameOf(result.problem, used);
      await dropIfRejected(problem, used);
      if (key === used) say({ problem });
      return { ok: false, problem };
    }
    await inTurn(async () => {
      if (key !== used) return;
      isProven = true;
      say({ account: result.account, problem: null });
      await keepIfWanted();
    });
    return result;
  }

  async function askNow({ id, model, request }: Extract<GateCommand, { type: 'ask' }>, signal: AbortSignal): Promise<AskResult> {
    if (lacksKey()) return { ...FAILED, problem: 'needs-key', mayHaveRun: false };
    const used = key;
    const { stream, ...rest } = request;
    const onDelta = stream ? (text: string) => emit({ type: 'delta', id, text }) : undefined;
    const result = await adapterWith(used).ask(model, { ...rest, signal, onDelta });
    if (result.ok) return result;
    const problem = await nameOf(result.problem, used);
    await dropIfRejected(problem, used);
    return { ...result, problem };
  }

  /** Runs beside the others. It can be stopped from the moment it was asked, also while it waits. */
  async function runBeside<Result>({ id, work, failed }: { id: number; work: (signal: AbortSignal) => Promise<Result>; failed: Result }): Promise<Result> {
    const controller = new AbortController();
    running.set(id, controller);
    try {
      await lastTurn;
      return await work(controller.signal);
    } catch {
      return failed;
    } finally {
      running.delete(id);
    }
  }

  return (command) => {
    if (keysIn === null && !isDoorCommand(command)) throw new Error('A door takes no key.');
    switch (command.type) {
      case 'open':
        void inTurn(() => openWith(command));
        return;
      case 'key':
        void inTurn(async () => {
          wantsToStay = command.stay;
          await takeKey(command.key.trim());
        });
        return;
      case 'exchange':
        void inTurn(() => exchange(command));
        return;
      case 'stay':
        void inTurn(() => setStay(command.stay));
        return;
      case 'forget':
        void inTurn(() => takeKey(null));
        return;
      case 'check': {
        const { id } = command;
        void runBeside<KeyCheck>({ id, work: checkNow, failed: { ok: false, problem: 'failed' } }).then((result) => emit({ type: 'checked', id, result }));
        return;
      }
      case 'ask': {
        const { id } = command;
        void runBeside<AskResult>({ id, work: (signal) => askNow(command, signal), failed: FAILED }).then((result) => emit({ type: 'answer', id, result }));
        return;
      }
      case 'abort':
        running.get(command.id)?.abort();
        return;
      default:
        command satisfies never;
    }
  };
}
