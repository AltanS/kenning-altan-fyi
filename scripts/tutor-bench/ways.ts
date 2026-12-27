/** The ways of asking for a talk. A is the guided one of the small class. B and C are the plain one, C with the facts again. */
import { ASK_TABLE, type AskStyle } from '#app/lib/ai/tutor/ask-table';
import { createPlainScene } from '#app/lib/ai/tutor/talk/plain';
import type { PartnerFor } from '../ai-gates/handle';

export const WAYS = ['A', 'B', 'C'] as const;
export type Way = (typeof WAYS)[number];

const plain =
  (style: AskStyle): PartnerFor =>
  (input) =>
    createPlainScene({ ...input, style, lines: [], level: 'A2' });

/** undefined: the way of the device run. */
export const TALKS = {
  A: undefined,
  B: plain(ASK_TABLE['talk-scene'].capable),
  C: plain(ASK_TABLE['talk-scene'].middle),
} satisfies Record<Way, PartnerFor | undefined>;
