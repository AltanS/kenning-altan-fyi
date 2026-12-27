/**
 * The course maker in a worker of its own. ITS FILE NAME IS PART OF THE POLICY: the server gives the file that is built
 * from this one no network at all (`MAKER_POLICY` in app/lib/ai/model/gate-rpc.ts). It asks its models over the
 * port that comes with "open".
 */
import { z } from 'zod';

import { makerStore } from '#app/lib/store/maker-store';
import { createMaker } from './maker';
import { askOverPort } from './port-models';
import type { MakerCommand, MakerEvent } from './protocol';

// Zod would try to compile with `new Function`, which the policy of this worker refuses.
z.config({ jitless: true });

type Maker = ReturnType<typeof createMaker>;

function makerOn(port: MessagePort): Maker {
  return createMaker({
    models: askOverPort(port),
    store: makerStore,
    emit: (event: MakerEvent) => self.postMessage(event, { transfer: [] }),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: Date.now,
    random: () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 2 ** 32,
    lock: async (work) => {
      await navigator.locks.request('own-course-run', work);
    },
  });
}

let maker: Maker | null = null;

self.addEventListener('message', ({ data, ports: [port] }: MessageEvent<MakerCommand>) => {
  if (port !== undefined) maker ??= makerOn(port);
  if (maker === null) throw new Error('The first command brings the port to the models.');
  void maker.handle(data);
});
