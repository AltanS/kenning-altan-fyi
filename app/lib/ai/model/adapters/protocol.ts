/**
 * What a wire protocol is: how a question is written, how an answer is read, and how a list of models is read. The
 * rules that hold for every protocol (waiting, the steps down for JSON, the bill, a lost answer) are in wire.ts.
 */
import type { JsonObject } from '#app/lib/json';
import type { Complaint } from '../problems';
import type { AskRequest, Dialect, Effort, ModelInfo, Place, SchemaLevel } from '../port';

export interface Writing {
  dialect: Dialect;
  model: string;
  request: AskRequest;
  /** null: no JSON is asked for. */
  level: SchemaLevel | null;
  /** The schema also stands in the system text. */
  system: string;
  /** null: no such field is sent. */
  effort: Effort | null;
  maxTokens: number;
  temperature: number | null;
  isStream: boolean;
  /** false: the server refused the field that asks for the numbers. */
  asksUsage: boolean;
}

/** What one piece of an answer tells: one event of a stream, or a whole answer. */
export interface Piece {
  words: string;
  /** The model wrote something that is not for the learner. */
  isThinking: boolean;
  finish: 'stop' | 'length' | 'refused' | 'failed' | null;
  complaint: Complaint | null;
  /** Nothing comes after this. */
  isEnd: boolean;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  /** The bill of this call. */
  usd: number | null;
}

export const NOTHING: Piece = { words: '', isThinking: false, finish: null, complaint: null, isEnd: false, model: null, inputTokens: null, outputTokens: null, usd: null };

export interface ModelList {
  dialect: Dialect;
  place: Place;
}

export interface WireProtocol {
  /** The ways of asking for JSON that this protocol has, the best first. The last one is always "none". */
  levels: readonly SchemaLevel[];
  bodyOf: (writing: Writing) => JsonObject;
  /** null: this is not an answer of this protocol. */
  readPiece: (data: string) => Piece | null;
  /** null: this is not a list of models. */
  readModels: (text: string, list: ModelList) => ModelInfo[] | null;
}
