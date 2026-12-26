/** The thin shell around bergamot-core.ts: the real engine, the real files, the real messages. */
import { loadBergamot } from '#app/vendor/bergamot/bergamot-translator.js';
import { readPackFile } from '#app/lib/packs/read';
import { createBergamotCore } from './bergamot-core';
import type { BergamotRequest } from './bergamot-protocol';

const core = createBergamotCore({ load: loadBergamot, readFile: readPackFile });

globalThis.addEventListener('message', (event: MessageEvent<BergamotRequest>) => {
  void core.answer(event.data).then((reply) => globalThis.postMessage(reply, { transfer: [] }));
});
