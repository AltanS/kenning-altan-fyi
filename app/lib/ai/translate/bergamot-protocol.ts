/** What the page and the Bergamot worker say to each other. Both sides come from our own build. */
import type { EngineReason } from '#app/lib/ai/contracts';
import type { Lang, PairKey } from '#app/lib/lang';

/** One direction of a route, with the addresses of its three files. */
export interface DirectionFiles {
  direction: PairKey;
  from: Lang;
  to: Lang;
  model: string;
  lex: string;
  vocab: string;
}

export interface BergamotJob {
  wasmUrl: string;
  /** How much memory the engines of all workers may hold together. */
  maxBytes: number;
  /** One direction, or two with English in the middle. */
  route: DirectionFiles[];
  text: string;
}

export interface BergamotRequest extends BergamotJob {
  id: number;
}

export type BergamotReply =
  | { id: number; ok: true; text: string; via: string | null; heapBytes: number }
  | { id: number; ok: false; message: string; reason: EngineReason | null };
