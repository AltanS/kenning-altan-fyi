/** Which adapter speaks for a connection. The only place in a gate that knows more than one protocol. */
import { createWireAdapter, type WireAdapter, type WireInput } from './adapters/wire';
import type { MakeAdapter } from './gate-host';
import type { GateTarget } from './gate-rpc';
import { placeOf } from './place';
import type { Protocol } from './port';
import { BROWSER_SURROUNDINGS } from './surroundings';

/** null: no gate speaks it. THE MESSAGES ADAPTER OF LAYER TAKES THE PLACE OF THE FIRST null, and nothing else changes. */
const ADAPTERS = {
  'chat-completions': createWireAdapter,
  'anthropic-messages': null,
  // Models of this device and of the browser. They need no network, so no gate.
  'device-engine': null,
  'prompt-api': null,
} satisfies Record<Protocol, ((input: WireInput) => WireAdapter) | null>;

/** The adapters of the gate, or the door, that was started with this target. */
export function adapterFor(target: GateTarget): MakeAdapter {
  return (input) => {
    const { protocol } = input.dialect;
    const create = ADAPTERS[protocol];
    if (create === null) throw new Error(`No adapter for ${protocol}`);
    return create({ ...input, place: placeOf(target), surroundings: BROWSER_SURROUNDINGS });
  };
}
