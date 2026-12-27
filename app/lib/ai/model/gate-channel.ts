/** Starts a gate, or a door, in this browser. */
import { gateFile } from './gate-file';
import type { ChannelEvents, GateChannel, OpenChannel } from './gate-link';
import { DOOR_PATH, DOOR_READY, GATE_PARAM, isDoorCommand, type GateCommand, type GateEvent, type GateTarget } from './gate-rpc';

/** A document of our own is there in a moment, and it says so before it has loaded. */
const DOOR_GRACE_MS = 1000;

function addressOf(path: string, target: GateTarget): URL {
  const address = new URL(path, window.location.href);
  address.searchParams.set(GATE_PARAM, target);
  return address;
}

function openWorker(target: GateTarget, { onEvent, onBroken }: ChannelEvents): GateChannel {
  const worker = new Worker(addressOf(gateFile, target), { type: 'module' });
  worker.addEventListener('message', ({ data }: MessageEvent<GateEvent>) => onEvent(data));
  worker.addEventListener('error', (event) => {
    event.preventDefault();
    onBroken();
  });
  return { post: (command) => worker.postMessage(command, []), stop: () => worker.terminate() };
}

function openDoor(target: GateTarget, { onEvent, onBroken }: ChannelEvents): GateChannel {
  const frame = document.createElement('iframe');
  const early: GateCommand[] = [];
  let port: MessagePort | null = null;

  function onReady({ source, origin, data, ports: [first] }: MessageEvent<unknown>): void {
    if (source !== frame.contentWindow || origin !== window.location.origin || data !== DOOR_READY || first === undefined) return;
    window.removeEventListener('message', onReady);
    port = first;
    port.addEventListener('message', (event: MessageEvent<GateEvent>) => onEvent(event.data));
    port.start();
    for (const command of early) port.postMessage(command);
  }

  window.addEventListener('message', onReady);
  frame.addEventListener('load', () => {
    setTimeout(() => {
      if (port === null) onBroken();
    }, DOOR_GRACE_MS);
  });
  frame.hidden = true;
  frame.src = addressOf(DOOR_PATH, target).href;
  document.body.append(frame);

  return {
    post: (command) => {
      if (!isDoorCommand(command)) throw new Error('A door takes no key.');
      if (port === null) early.push(command);
      port?.postMessage(command);
    },
    stop: () => {
      window.removeEventListener('message', onReady);
      port?.close();
      frame.remove();
    },
  };
}

/** Plain http goes through a door, everything else through a worker. */
export const openGate: OpenChannel = (target, events) => (target.startsWith('http://') ? openDoor(target, events) : openWorker(target, events));
