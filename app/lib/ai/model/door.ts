/**
 * The door: what a gate does, in a hidden frame of our own origin, for the one case that a worker cannot do. Chrome
 * blocks plain http to the home network from a worker, also after the permission, and allows it to a page.
 *
 * IT HAS NO KEY, and no command gives it one: the page can read into a frame of its own origin.
 */
import { adapterFor } from './adapter-for';
import { createGateHost } from './gate-host';
import { DOOR_READY, type DoorCommand, type GateEvent, type GateTarget } from './gate-rpc';
import { browserFacts, whyNoAnswer } from './no-answer';

export function startDoor(target: GateTarget): void {
  // Chrome knows by itself that 192.168.1.10 is at home. For a name like "nas" it has to be told.
  const atHome: RequestInit = target.startsWith('http://') ? { targetAddressSpace: 'local' } : {};
  const { port1, port2 } = new MessageChannel();
  const run = createGateHost({
    emit: (event: GateEvent) => port1.postMessage(event),
    keysIn: null,
    makeAdapter: adapterFor(target),
    send: (input, init) => fetch(input, { ...init, ...atHome }),
    whyNoAnswer: () => whyNoAnswer(target, browserFacts),
  });
  port1.addEventListener('message', ({ data }: MessageEvent<DoorCommand>) => run(data));
  port1.start();
  window.parent.postMessage(DOOR_READY, window.location.origin, [port2]);
}
