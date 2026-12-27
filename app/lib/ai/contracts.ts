/**
 * CONTRACT 5 of 8. Target path in the app: app/lib/ai/contracts.ts
 * Owner after the fan-out: lead. The engine owner proposes changes, the lead applies them.
 *
 * Base: F1 section 3.5. Changes:
 *   1. No structured output. No feature depends on JSON from a model (bench: 20 of 36 tool calls).
 *   2. TranslationResult gains `registerUnknown`, EngineStatus gains `bytesReverse` (O6).
 *   3. The model may give a SECOND, labelled translation (ruling L2-18).
 *      The first answer always comes from a translation engine.
 *   4. Speech is output only. No microphone in this round.
 *   5. Engine ids name a role, not a product, so another engine changes data and no type.
 * Changes after the engine round (design/O5/DESIGN.md, rulings L3-8 to L3-12):
 *   6. Tier 'd': a laptop without WebGPU that runs the model on processor threads.
 *   7. The second answer says why it is not there (SecondAnswer). A result knows its role and if it is weak.
 *   8. 'why' is no model feature. The sentence is written when the course is built and ships in ItemBase.why.
 *   9. A sentence note is a matched part or a new example. The kept note holds the translation it was matched with.
 *  10. The gates are gone (ruling R4). What our tests say about a model is information: app/lib/ai/tutor/results.ts.
 *
 * The values of the engine table are in design/F2/FINAL.md section 4.
 */
import type { Lang, PairKey } from '#app/lib/lang';

// ───────────────────────── device ─────────────────────────

/**
 * 'a': no model on this device. This tier is the design centre: it is a complete product.
 * 'b': a phone or tablet with WebGPU. No model in this round, so it behaves like 'a'.
 * 'c': a laptop with WebGPU. The model runs on the graphics chip.
 * 'd': a laptop without WebGPU. The model runs on processor threads and needs cross-origin isolation.
 */
export type DeviceTier = 'a' | 'b' | 'c' | 'd';

/** Why a device has its tier. Machine code for the device check page and Settings. Never user copy. */
export type TierReason =
  | 'laptop'
  | 'laptop-cpu'
  | 'phone'
  | 'no-webgpu'
  | 'adapter-refused'
  | 'not-isolated'
  | 'too-little-memory'
  | 'too-few-cores'
  | 'browser-not-tested';

export interface Capability {
  tier: DeviceTier;
  reason: TierReason;
  /** An adapter that is not a software fallback and has shader-f16. */
  webgpu: boolean;
  mobile: boolean;
  /** The browser has its own Translator API. */
  browserTranslator: boolean;
  /** self.crossOriginIsolated. Without it the processor runtime has one thread and is of no use. */
  isolated: boolean;
  /** navigator.hardwareConcurrency. */
  cores: number;
  /** navigator.deviceMemory. null in Firefox and Safari, which do not tell. */
  memoryGB: number | null;
  /**
   * Quota minus usage from navigator.storage.estimate(). null when the browser does not say.
   * An upper bound, not free disk space: Chrome reports its usage plus 10 GiB. Only a failed write tells the truth.
   */
  freeBytes: number | null;
  /** navigator.storage.persisted(). false means the browser may clear this site. */
  persisted: boolean;
}

export type DetectCapability = () => Promise<Capability>;

// ───────────────────────── translation ─────────────────────────

/**
 * 'browser': the browser's own Translator API. 'bergamot': our CPU engine, through English for a non-English pair.
 * 'direct': a model made for one pair with no middle step. No engine of this kind ships in this release (L3-11).
 * 'model': the language model, used only for a second answer.
 */
export type TranslationEngineId = 'browser' | 'bergamot' | 'direct' | 'model';

/** Machine code, never user copy. 'needs-tap': the browser engine asks for a user gesture. 'metered': ask once more before a download. */
export type EngineReason =
  | 'other-tab'
  | 'device-lost'
  | 'no-room'
  | 'evicted'
  | 'not-isolated'
  | 'too-little-memory'
  | 'needs-tap'
  | 'metered'
  | 'network'
  | 'hash';

export interface EngineStatus {
  state: 'unavailable' | 'needs-download' | 'downloading' | 'ready' | 'failed';
  /** Size of what is missing for this direction. The browser engine never sets it: it reports no size. */
  bytes?: number;
  /** Size of what is missing for the way back. */
  bytesReverse?: number;
  /** 0 to 1 while downloading. */
  progress?: number;
  reason?: EngineReason;
}

export interface TranslationRequest {
  text: string;
  from: Lang;
  to: Lang;
  signal?: AbortSignal;
  /** Called after each sentence of a long text, with all text so far. */
  onPart?: (textSoFar: string) => void;
}

/**
 * A better engine than the one that answered, per the order of EngineChoice.first. The answer stands: a screen
 * offers this beside it, and calls prepare() inside the tap.
 */
export interface EngineOffer {
  engine: TranslationEngineId;
  /** 'download': it has to be fetched first. 'tap': it is on the device, and the browser starts it only on a tap. */
  needs: 'tap' | 'download';
  /** Size of the download. The browser engine reports none. */
  bytes?: number;
}

export interface TranslationResult {
  /** Only from Translator.translate, never from one engine. Absent when the best engine answered. */
  offer?: EngineOffer;
  text: string;
  engine: TranslationEngineId;
  /** 'second' carries the mark "On-device AI". A screen never guesses this from the engine id. */
  role: 'first' | 'second';
  /** This engine is known to be weak for this pair (EngineChoice.weak), and the screen says so. */
  weak: boolean;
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

export interface SecondRequest extends TranslationRequest {
  /** The text of the first answer. A second answer with the same words comes back as 'same'. */
  first: string;
}

/** The screen draws each case in another way, so none of them is null. */
export type SecondAnswer =
  /** `unread`: no fluent person has read what this model writes here. The screen says so. */
  | { state: 'ok'; result: TranslationResult; unread: boolean }
  | { state: 'same' }
  /** The guard stopped the text. The first answer stays alone. */
  | { state: 'refused'; failure: GuardFailure }
  /** No model on the device, or the model is open in another tab. */
  | { state: 'absent' };

/** What the screens call. It chooses engines from the EngineTable and from what is on the device. */
export interface Translator {
  status(from: Lang, to: Lang): Promise<EngineStatus>;
  prepare(from: Lang, to: Lang, opts?: { signal?: AbortSignal; onProgress?: (progress: number) => void }): Promise<void>;
  /** The first answer. Always a translation engine, never the language model. */
  translate(request: TranslationRequest): Promise<TranslationResult>;
  /** A second answer from the language model. It never replaces the first one. */
  second(request: SecondRequest): Promise<SecondAnswer>;
}

/** Engines to try in order for the first answer, and the engine of the second answer. */
export interface EngineChoice {
  first: TranslationEngineId[];
  second: 'model' | null;
  /** Engines of `first` that are known to be weak for this pair. */
  weak: TranslationEngineId[];
}

/** app/lib/ai/engine-table.ts. A pair with no entry is the same language twice. */
export type EngineTable = Record<DeviceTier, Partial<Record<PairKey, EngineChoice>>>;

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
  /** 'length' comes from the token count, because the LiteRT runtime reports a normal stop at the limit too. */
  finish: 'stop' | 'length' | 'abort';
  stats: { ttftMs: number; tokens: number; tps: number };
}

/** Plain text in, plain text out. One tab holds the model, under the Web Lock LM_LOCK. */
export interface LanguageModel {
  /** File name and the first 8 characters of its sha256, for example "gemma-4-E4B-it-web@3904d826". It keys the test results. */
  readonly modelId: string;
  /** 'litert' on tier 'c', 'wllama' on tier 'd'. They load different files of the same model. */
  readonly runtime: 'litert' | 'wllama';
  status(): Promise<EngineStatus>;
  load(opts?: { signal?: AbortSignal; onProgress?: (progress: number) => void }): Promise<void>;
  generate(request: GenerateRequest): Promise<GenerateResult>;
  /** Ends the worker. Nothing less gives the memory back. */
  unload(): Promise<void>;
}

export const LM_LOCK = 'kenning-lm';

// ───────────────────────── model output ─────────────────────────

export type GuardFailure =
  | 'think-tags'
  | 'too-long'
  | 'wrong-language'
  | 'unknown-form'
  | 'markup'
  | 'empty'
  /** A copied part does not stand in its sentence. */
  | 'not-in-sentence'
  /** A digit that neither the scene card, the input nor the learner gave. */
  | 'new-number'
  /** A word that judges the learner, or steps out of the role. */
  | 'verdict'
  | 'repeat'
  /** A translation far shorter or longer than its source. */
  | 'length-ratio';

/** Every model text passes the guards before a screen sees it. A failed guard shows the written fallback. */
export type GuardResult = { ok: true; text: string } | { ok: false; failure: GuardFailure };

/**
 * One note of "Explain this sentence". Code adds the word list facts and the rule card, the model does not write them.
 * 'part': `words` stand in the sentence, `text` holds the matching words of the translation.
 * 'example': `words` is the phrase, `text` is a new sentence with it.
 */
export interface SentenceNote {
  kind: 'part' | 'example';
  words: string[];
  text: string;
}

/** The body of a DocumentRow of kind 'sentence-notes'. */
export interface SentenceNotesBody {
  sentence: string;
  lang: Lang;
  /** The parts point at words of this text, so a kept note needs it. */
  translation: string;
  translationLang: Lang;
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
