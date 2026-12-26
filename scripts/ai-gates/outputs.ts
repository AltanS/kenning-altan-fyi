/** The lines of a run as the outputs that a reader judges and the score counts. */
import type { ModelFeature } from '#app/lib/ai/contracts';
import type { Lang } from '#app/lib/lang';
import { lineKey, type RunLine, type RunTurn } from './lines';

export interface DialogueTurn {
  learner: string;
  /** null: the partner said nothing, the screen showed a fixed note of its own. */
  partner: string | null;
}

export interface Output {
  /** The same for two runs, so their outputs stand side by side. */
  id: string;
  run: { modelId: string; tier: 'c' | 'd' };
  feature: ModelFeature;
  target: Lang;
  source: Lang | null;
  itemId: string;
  /** null: refused, nothing to judge. */
  content: string | DialogueTurn[] | null;
  /** Outputs that were asked for. A talk counts its partner lines. */
  asked: number;
  /** Outputs that a reader judges. */
  samples: number;
  /** Refused by a guard. In a talk the learner then sees a written line of the card. */
  notShown: number;
  failure: string | null;
  ms: number[];
}

/** "two new sentences" is what the feature asks for, so each is its own output. */
const EXAMPLES_PER_PHRASE = 2;

const spaced = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * The model was asked and none of the line is its own: the guards refused both tries. A line that code wrote without
 * asking (goodbye, sum) has no raw text and is no refusal.
 */
export function isFallbackTurn(turn: RunTurn): boolean {
  if (turn.line === null || turn.by.length === 0) return false;
  const raw = turn.by.map(spaced);
  const sentences = spaced(turn.line).split(/(?<=[.!?…])\s+/);
  return !sentences.some((sentence) => raw.some((text) => text.includes(sentence)));
}

export function partnerLineCount(turns: readonly DialogueTurn[]): number {
  return turns.filter((turn) => turn.partner !== null).length;
}

type Head = Pick<Output, 'run' | 'feature' | 'target' | 'source' | 'itemId'>;

function talkOutput(head: Head, id: string, turns: readonly RunTurn[]): Output {
  const dialogue = turns.map((turn) => ({ learner: turn.says, partner: turn.line }));
  const lines = partnerLineCount(dialogue);
  return {
    ...head,
    id,
    content: dialogue,
    asked: lines,
    samples: lines,
    notShown: turns.filter(isFallbackTurn).length,
    failure: null,
    ms: turns.map((turn) => turn.ms),
  };
}

function single(head: Head, id: string, text: string | null, failure: string | null, ms: number): Output {
  const shown = text !== null;
  return {
    ...head,
    id,
    content: text,
    asked: 1,
    samples: shown ? 1 : 0,
    notShown: shown ? 0 : 1,
    failure: shown ? null : failure,
    ms: [ms],
  };
}

export function outputsOf(line: RunLine): Output[] {
  const { modelId, tier, feature, target, source, itemId } = line;
  const head: Head = { run: { modelId, tier }, feature, target, source, itemId };
  const id = [feature, target, source ?? '-', itemId].join('|');
  if (feature === 'talk') {
    if (line.turns === undefined) throw new Error(`The talk line ${lineKey(line)} has no turns.`);
    return [talkOutput(head, id, line.turns)];
  }
  if (feature !== 'more-examples') return [single(head, id, line.shown, line.failure, line.ms)];
  const sentences = line.shown?.split('\n') ?? [];
  return Array.from({ length: EXAMPLES_PER_PHRASE }, (_, slot) =>
    single(head, `${id}|${slot}`, sentences[slot] ?? null, line.failure ?? 'dropped-line', line.ms),
  );
}

export const runKey = (run: Output['run']) => `${run.modelId}|${run.tier}`;
