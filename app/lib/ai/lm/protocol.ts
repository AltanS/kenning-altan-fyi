/**
 * What crosses the thread border. Both workers speak it, so the client does not know which runtime runs.
 * Both ends are our own build, so the messages are typed and not parsed.
 */
import type { ChatMessage, EngineReason, GenerateResult } from '#app/lib/ai/contracts';

export interface ModelFiles {
  /** LiteRT: the .js loader next to its .wasm. wllama: the .wasm. */
  wasmUrl: string;
  modelUrl: string;
}

export interface LoadJob extends ModelFiles {
  /** The window: how many tokens the question and its answer may have together. It is fixed until the worker ends. */
  contextTokens: number;
}

export interface GenerateJob {
  system: string;
  messages: ChatMessage[];
  maxTokens: number;
  temperature: number;
}

export type ClientMessage =
  | { type: 'load'; id: number; job: LoadJob }
  | { type: 'generate'; id: number; job: GenerateJob }
  /** `id` is the id of the request to stop. */
  | { type: 'abort'; id: number };

export type WorkerMessage =
  | { type: 'progress'; id: number; progress: number }
  | { type: 'token'; id: number; chunk: string }
  /** `result` is null for a finished load. */
  | { type: 'result'; id: number; result: GenerateResult | null }
  /** `reason` null is a crash with no better name. */
  | { type: 'error'; id: number; reason: EngineReason | null; message: string }
  | { type: 'device-lost'; message: string };
