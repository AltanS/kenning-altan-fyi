/**
 * The one worker that may reach openrouter.ai. ITS FILE NAME IS PART OF THE POLICY: the server gives the file
 * that is built from this one, and no other, `connect-src https://openrouter.ai` (app/lib/shell/policy.ts).
 */
import { z } from 'zod';

import { makerStore } from '#app/lib/store/maker-store';
import { createMaker } from './maker';
import { createOpenRouter } from './openrouter';
import type { MakerCommand, MakerEvent } from './protocol';

// Zod would try to compile with `new Function`, which the policy of this worker refuses.
z.config({ jitless: true });

const maker = createMaker({
  router: createOpenRouter((input, init) => fetch(input, init)),
  store: makerStore,
  emit: (event: MakerEvent) => self.postMessage(event, { transfer: [] }),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: Date.now,
  random: () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 2 ** 32,
  lock: async (work) => {
    await navigator.locks.request('own-course-run', work);
  },
});

self.addEventListener('message', (event: MessageEvent<MakerCommand>) => {
  void maker.handle(event.data);
});
