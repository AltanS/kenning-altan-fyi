/**
 * The gate: the only thing that talks to a provider. ITS FILE NAME IS PART OF THE POLICY: the server and the
 * service worker give the file that is built from this one a policy that names the one address behind "?to="
 * (gate-rpc.ts), at each start.
 *
 * THE SAME FILE IS THE SCRIPT OF A DOOR (door.ts). Its document has the policy then, and "?to=" too.
 */
import { z } from 'zod';

import { keyStore } from '#app/lib/store/key-store';
import { adapterFor } from './adapter-for';
import { startDoor } from './door';
import { createGateHost } from './gate-host';
import { GATE_PARAM, isGateTarget, type GateCommand, type GateEvent, type GateTarget } from './gate-rpc';
import { browserFacts, whyNoAnswer } from './no-answer';

// Zod would try to compile with `new Function`, which the policy of a gate refuses.
z.config({ jitless: true });

function startGate(target: GateTarget): void {
  const run = createGateHost({
    emit: (event: GateEvent) => self.postMessage(event, { transfer: [] }),
    keysIn: (database) => keyStore({ database, target }),
    makeAdapter: adapterFor(target),
    send: (input, init) => fetch(input, init),
    whyNoAnswer: () => whyNoAnswer(target, browserFacts),
  });
  self.addEventListener('message', ({ data }: MessageEvent<GateCommand>) => run(data));
}

const target = new URL(self.location.href).searchParams.get(GATE_PARAM) ?? '';
if (!isGateTarget(target)) throw new Error('A gate starts with a target.');

const start = 'document' in globalThis ? startDoor : startGate;
start(target);
