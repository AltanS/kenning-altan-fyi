/**
 * CONTRACT 5 of 8. Target path in the app: app/lib/ai/contracts.ts
 * Owner after the fan-out: lead. The engine owner proposes changes, the lead applies them.
 *
 * Base: F1 section 3.5. Changes:
 *   1. No structured output. No feature depends on JSON from a model (bench: 20 of 36 tool calls).
 *   2. TranslationResult gains `registerUnknown`, EngineStatus gains `bytesReverse` (O6).
 *   3. The model may give a SECOND, labelled translation where a gate allows it (ruling L2-18).
 *      The first answer always comes from a translation engine.
 *   4. Speech is output only. No microphone in this round.
 *   5. Engine ids name a role, not a product, so the open engine choice (O5) changes data and no type.
 *
 * SLOT O5: which engine serves which pair on which tier is the EngineTable in
 * app/lib/ai/engine-table.ts. Its values are not decided here.
 */
import type { ExplainLang, Lang, PairKey } from '#app/lib/lang';

// ───────────────────────── device ─────────────────────────

/** 'a': no WebGPU. 'b': WebGPU phone. 'c': WebGPU laptop. Tier 'a' is the design centre: it is a complete product. */
export type DeviceTier = 'a' | 'b' | 'c';

export interface Capability {
  tier: DeviceTier;
  /** Machine code for the device check page and Settings. Never user copy. */
  reason: 'no-webgpu' | 'adapter-refused' | 'phone' | 'laptop';
  webgpu: boolean;
  mobile: boolean;
  /** The browser has its own Translator API. */
  browserTranslator: boolean;
  /** Quota minus usage from navigator.storage.estimate(). null when the browser does not say. */
  freeBytes: number | null;
  /** navigator.storage.persisted(). false means the browser may clear this site. */
  persisted: boolean;
}

export type DetectCapability = () => Promise<Capability>;

// ───────────────────────── translation ─────────────────────────

/**
 * 'browser': the browser's own Translator API. 'bergamot': our CPU engine, through English for a non-English pair.
 * 'direct': a model made for one pair with no middle step. 'model': the language model, used only for a second answer.
 */
export type TranslationEngineId = 'browser' | 'bergamot' | 'direct' | 'model';

export interface EngineStatus {
  state: 'unavailable' | 'needs-download' | 'downloading' | 'ready' | 'failed';
  /** Size of what is missing for this direction. The browser engine never sets it: it reports no size. */
  bytes?: number;
  /** Size of what is missing for the way back. */
  bytesReverse?: number;
  /** 0 to 1 while downloading. */
  progress?: number;
  /** Machine code, never user copy. */
  reason?: string;
}

export interface TranslationRequest {
  text: string;
  from: Lang;
  to: Lang;
  signal?: AbortSignal;
}

export interface TranslationResult {
  text: string;
  engine: TranslationEngineId;
  /** The English middle step of a pivot answer. Shown by default for a pivot pair (ruling L2-8). */
  pivot: { via: 'en'; text: string } | null;
  /** true when the answer went through English and addresses a person: du and Sie, sen and siz can be mixed up. */
  registerUnknown: boolean;
  ms: number;
}

/** One engine. Lives behind the Translator below. */
export interface TranslationEngine {
  readonly id: TranslationEngineId;
  status(from: Lang, to: Lang): Promise<EngineStatus>;
  /** Call inside the tap. The browser engine needs user activation for a download. */
  prepare(from: Lang, to: Lang, opts?: { signal?: AbortSignal; onProgress?: (progress: number) => void }): Promise<void>;
  translate(request: TranslationRequest): Promise<TranslationResult>;
  release(): Promise<void>;
}

/** What the screens call. It chooses engines from the EngineTable and from what is on the device. */
export interface Translator {
  status(from: Lang, to: Lang): Promise<EngineStatus>;
  prepare(from: Lang, to: Lang, opts?: { signal?: AbortSignal; onProgress?: (progress: number) => void }): Promise<void>;
  /** The first answer. Always a translation engine, never the language model. */
  translate(request: TranslationRequest): Promise<TranslationResult>;
  /**
   * A second answer from the language model, drawn with the mark "On-device AI".
   * null where the gate 'translate' does not allow it for this pair, or no model is loaded.
   */
  second(request: TranslationRequest): Promise<TranslationResult | null>;
}

/** Engines to try in order for the first answer, and the engine of the second answer. */
export interface EngineChoice {
  first: TranslationEngineId[];
  second: 'model' | null;
}

/** SLOT O5. One entry per directed pair and tier. The values come from the engine round, not from this file. */
export type EngineTable = Record<DeviceTier, Record<PairKey, EngineChoice>>;

// ───────────────────────── language model ─────────────────────────

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface GenerateRequest {
  /** Fixed per feature, so the runtime can keep the prefix. */
  system: string;
  messages: ChatMessage[];
  maxTokens: number;
  temperature?: number;
  signal?: AbortSignal;
  onToken?: (chunk: string) => void;
}

export interface GenerateResult {
  text: string;
  finish: 'stop' | 'length' | 'abort';
  stats: { ttftMs: number; tokens: number; tps: number };
}

/** Plain text in, plain text out. One tab holds the model, under the Web Lock LM_LOCK. */
export interface LanguageModel {
  /** Pinned id with revision, for example "gemma-4-e2b@c6a1202a". It keys the gate file. */
  readonly modelId: string;
  status(): Promise<EngineStatus>;
  load(opts?: { signal?: AbortSignal; onProgress?: (progress: number) => void }): Promise<void>;
  generate(request: GenerateRequest): Promise<GenerateResult>;
  unload(): Promise<void>;
}

export const LM_LOCK = 'kenning-lm';

// ───────────────────────── gates ─────────────────────────

/**
 * What a model may do. A feature that the gate does not allow is absent, not greyed out.
 * No feature gives a verdict, a correction, a key, a rating or a write to the learner model (L1-3, L2-20).
 */
export type ModelFeature = 'explain-sentence' | 'talk' | 'why' | 'translate';

export interface GateContext {
  modelId: string;
  feature: ModelFeature;
  /** The language the model writes about or in. */
  target: Lang;
  /** The source language, for 'translate' only. */
  source: Lang | null;
  explainIn: ExplainLang;
}

export interface FeatureGate {
  allows(context: GateContext): boolean;
}

/** One measured result. `pass` needs at least 40 samples, at least 95% clean, and a named reader. */
export interface GateEntry {
  modelId: string;
  feature: ModelFeature;
  target: Lang;
  source: Lang | null;
  tier: DeviceTier;
  samples: number;
  clean: number;
  /** The person fluent in `target` who read the outputs. Empty means no reader, and then `pass` must be false. */
  readBy: string;
  pass: boolean;
}

/** app/lib/ai/gates.json. Written by the gate run, never by hand. */
export interface GateFile {
  generatedAt: string;
  entries: GateEntry[];
}

// ───────────────────────── model output ─────────────────────────

export type GuardFailure = 'think-tags' | 'too-long' | 'wrong-language' | 'unknown-form' | 'markup' | 'empty';

/** Every model text passes the guards before a screen sees it. A failed guard shows the written fallback. */
export type GuardResult = { ok: true; text: string } | { ok: false; failure: GuardFailure };

/** One note of "Explain this sentence". `words` are words of the sentence that the note is about. */
export interface SentenceNote {
  words: string[];
  text: string;
}

/** The body of a DocumentRow of kind 'sentence-notes'. */
export interface SentenceNotesBody {
  sentence: string;
  lang: Lang;
  explainIn: ExplainLang;
  notes: SentenceNote[];
  modelId: string;
}

/** One line of a talk. A talk is not stored and writes no review event. */
export interface TalkLine {
  who: 'partner' | 'learner';
  text: string;
}

// ───────────────────────── speech ─────────────────────────

/** Output only, and only voices that report as local. The copy says "your phone's own voice". */
export interface Speech {
  localVoices(lang: Lang): Promise<{ id: string; name: string }[]>;
  speak(text: string, lang: Lang, opts?: { rate?: number }): Promise<void>;
  cancel(): void;
}
