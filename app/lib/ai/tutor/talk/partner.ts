/** Who plays the other person of a talk. Both ways of a talk and both kinds of talk give this. */
import type { ChatMessage, TalkLine } from '#app/lib/ai/contracts';
import type { AiProblem } from '#app/lib/ai/model/port';
import type { AskStyle } from '#app/lib/ai/tutor/ask-table';
import type { TalkTurn } from '#app/lib/ai/tutor/contracts';

export interface LineRequest {
  system: string;
  messages: ChatMessage[];
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
}

export type LineAnswer = { ok: true; text: string; finish: 'stop' | 'length' } | { ok: false; problem: AiProblem };

/** One question to the model. Which model it is, and through whom, is not the business of a partner. */
export type AskLine = (request: LineRequest) => Promise<LineAnswer>;

/** The parts of a row of the ask table that shape a line. */
export type LineStyle = Pick<AskStyle, 'maxTokens' | 'temperature' | 'againTemperature' | 'historyTurns'>;

export type SaidTurn = { state: 'ok'; turn: TalkTurn } | { state: 'problem'; problem: AiProblem };

export interface Partner {
  /** A getter: the opening of a free talk is written by the model in `warmUp`. */
  readonly opening: string;
  readonly maxTurns: number;
  /** One request, so that the model is loaded and has read its long system text before the learner has written. */
  warmUp(signal?: AbortSignal): Promise<'ready' | AiProblem>;
  /** After a problem the talk stands where it stood, and the same line can be sent again. */
  say(text: string, signal?: AbortSignal): Promise<SaidTurn>;
  lines(): readonly TalkLine[];
  usedGoals(): ReadonlySet<string>;
}

/** The first try, and the second one where the row has it. */
export function triesOf({ temperature, againTemperature }: Pick<AskStyle, 'temperature' | 'againTemperature'>): number[] {
  return againTemperature === null ? [temperature] : [temperature, againTemperature];
}

/** A talk that goes on after a reload. A last line that nobody answered is left out, so that it can be sent again. */
export function answeredLines(lines: readonly TalkLine[]): readonly TalkLine[] {
  return lines.at(-1)?.who === 'learner' ? lines.slice(0, -1) : lines;
}
