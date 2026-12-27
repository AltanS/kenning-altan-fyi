/**
 * The page's side of one gate or door. The router and the connections call this. It passes the key on and keeps none.
 * How a gate is started is in gate-channel.ts, so that this file runs in a test.
 */
import type { GateCommand, GateEvent, GateState, GateTarget } from './gate-rpc';
import { NO_USAGE, type AskRequest, type AskResult, type Connection, type KeyCheck, type ModelInfo } from './port';

export interface GateChannel {
  post: (command: GateCommand) => void;
  stop: () => void;
}

export interface ChannelEvents {
  onEvent: (event: GateEvent) => void;
  /** It did not start, or it crashed. */
  onBroken: () => void;
}

export type OpenChannel = (target: GateTarget, events: ChannelEvents) => GateChannel;

export interface GateLink {
  /** null until the gate has said something. */
  state: () => GateState | null;
  subscribe: (listener: () => void) => () => void;
  /** The key goes in and is checked at once. A key that the provider refuses is forgotten. */
  giveKey: (key: string, opts: { stay: boolean }) => Promise<KeyCheck>;
  finishSignIn: (answer: { code: string; verifier: string }, opts: { stay: boolean }) => Promise<KeyCheck>;
  setStay: (stay: boolean) => void;
  /** In memory and on the device. Rejects when the key is still on the device. */
  forget: () => Promise<void>;
  /** Also what makes the browser ask its question about local servers. Call it in a tap. */
  check: () => Promise<KeyCheck>;
  ask: (info: ModelInfo, request: AskRequest) => Promise<AskResult>;
  /** A key that is only in memory goes with it. */
  stop: () => void;
}

type Unanswered = Extract<AskResult, { ok: false }>;

const BROKEN: Unanswered = { ok: false, problem: 'failed', usage: NO_USAGE, retryAfterMs: null, mayHaveRun: true };
const STOPPED: Unanswered = { ...BROKEN, problem: 'stopped', mayHaveRun: false };

interface Waiting {
  onDelta?: (text: string) => void;
  onAnswer: (result: AskResult) => void;
}

/** The connection has a target and an address, so not the model file of this device and not the browser's own. */
export type GatedConnection = Pick<Connection, 'id' | 'provider'> & { target: GateTarget; baseUrl: string };

export function hasGate(connection: Connection): connection is Connection & GatedConnection {
  return connection.target !== null && connection.baseUrl !== null;
}

export interface GateLinkOptions {
  connection: GatedConnection;
  /** The open database of the reader. A kept key lies there. */
  database: string;
  /** `openGate` of gate-channel.ts, or a fake. */
  openChannel: OpenChannel;
}

/** What closes each gate that is open in this page. */
const openGates = new Set<() => void>();

/** For sign-out: every key that is only in memory goes, and no gate is left that could write one back. */
export function stopGates(): void {
  for (const stop of openGates) stop();
}

/** One gate for one connection. It starts at the first call that needs it, and again after a crash. */
export function linkGate({ connection, database, openChannel }: GateLinkOptions): GateLink {
  const { id: connectionId, provider, baseUrl, target } = connection;
  const listeners = new Set<() => void>();
  const asks = new Map<number, Waiting>();
  const checks = new Map<number, (result: KeyCheck) => void>();
  let channel: GateChannel | null = null;
  let state: GateState | null = null;
  let lastId = 0;

  function set(next: GateState | null): void {
    state = next;
    for (const listener of listeners) listener();
  }

  function hear(event: GateEvent): void {
    switch (event.type) {
      case 'state':
        set(event.state);
        return;
      case 'delta':
        asks.get(event.id)?.onDelta?.(event.text);
        return;
      case 'answer':
        asks.get(event.id)?.onAnswer(event.result);
        return;
      case 'checked':
        checks.get(event.id)?.(event.result);
        return;
      default:
        event satisfies never;
    }
  }

  /** Whoever waits gets an answer, and the next call starts a new gate. */
  function close(answer: Unanswered): void {
    channel?.stop();
    channel = null;
    openGates.delete(stop);
    for (const { onAnswer } of asks.values()) onAnswer(answer);
    for (const onResult of checks.values()) onResult({ ok: false, problem: answer.problem });
    set(null);
  }

  function stop(): void {
    close(STOPPED);
  }

  function open(): GateChannel {
    if (channel !== null) return channel;
    openGates.add(stop);
    // A gate that was closed can still have something on its way. It is not about the gate of now.
    const mine: GateChannel = openChannel(target, {
      onEvent: (event) => {
        if (channel === mine) hear(event);
      },
      onBroken: () => {
        if (channel === mine) close(BROKEN);
      },
    });
    channel = mine;
    mine.post({ type: 'open', database, connectionId, provider, baseUrl });
    return mine;
  }

  function check(): Promise<KeyCheck> {
    const id = (lastId += 1);
    return new Promise((resolve) => {
      checks.set(id, (result) => {
        checks.delete(id);
        resolve(result);
      });
      open().post({ type: 'check', id });
    });
  }

  function ask(info: ModelInfo, { onDelta, signal, ...rest }: AskRequest): Promise<AskResult> {
    if (signal?.aborted) return Promise.resolve(STOPPED);
    const id = (lastId += 1);
    return new Promise((resolve) => {
      const abort = (): void => channel?.post({ type: 'abort', id });
      asks.set(id, {
        onDelta,
        onAnswer: (result) => {
          asks.delete(id);
          signal?.removeEventListener('abort', abort);
          resolve(result);
        },
      });
      signal?.addEventListener('abort', abort);
      open().post({ type: 'ask', id, info, request: { ...rest, stream: onDelta !== undefined } });
    });
  }

  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    giveKey: (key, { stay }) => {
      open().post({ type: 'key', key, stay });
      return check();
    },
    finishSignIn: ({ code, verifier }, { stay }) => {
      open().post({ type: 'exchange', code, verifier, stay });
      return check();
    },
    setStay: (stay) => open().post({ type: 'stay', stay }),
    forget: () =>
      new Promise((resolve, reject) => {
        const onState = (): void => {
          // Still what the gate said when it opened.
          if (state?.hasKey) return;
          listeners.delete(onState);
          if (state === null || state.isKept) {
            reject(new Error('The key may still be on this device.'));
            return;
          }
          resolve();
        };
        listeners.add(onState);
        open().post({ type: 'forget' });
      }),
    check,
    ask,
    stop,
  };
}
