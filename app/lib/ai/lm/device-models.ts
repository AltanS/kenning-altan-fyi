/**
 * F4 CONTRACT 5 of 7.
 * Owner after the fan-out: LAYER. client.ts loads any row of it.
 *
 * WHICH FILE RUNS ON WHICH DEVICE IS DATA. A new file of a model is a new row with a new id, and the old row turns
 * 'retired': it runs where it is, and nobody is offered it any more. What our tests say goes by 'family'
 * (tutor/results.ts), so a new file waits until the bench has asked it too.
 *
 * Sizes and hashes: scripts/packs/pins.json, the files in bench/tutor/device-packs (read 2026-12-27), and the
 * model cards named in research/local-tutor-2026-12.md. A null is a number that nobody has measured here yet.
 * The build fails while a row that is offered has a null hash (tests/unit/packs/device-models.test.ts).
 *
 * THE PIN OF E4B MOVED TO '-gpu' (2026-12-27): measured on Radeon 780M, '-gpu' passed every window up to 32,768
 * tokens (29,421 input tokens, peak 3.82 GB graphics memory) while '-web' broke at 32,768 (passed up to 24,576,
 * peak 3.30 GB). '-gpu' also scored higher on grounded questions and has full talk-scene bench coverage.
 */
import type { Capability } from '#app/lib/ai/contracts';
import type { ModelClass } from '#app/lib/ai/tutor/ask-table';

export type DeviceRuntime = 'litert' | 'wllama';

export interface DeviceModel {
  /** The id of the pack in the manifest. */
  packId: string;
  /** The pack of the engine it needs. */
  enginePackId: string;
  /** The file as its maker names it. */
  file: string;
  /** Of the file. null: the pin is not set. */
  sha256: string | null;
  runtime: DeviceRuntime;
  /** The key of the test results. */
  family: string;
  cls: ModelClass;
  /** The download. */
  bytes: number;
  /** What a loaded model takes: graphics memory for 'litert', memory of the tab for 'wllama'. null: not measured. */
  memoryBytes: number | null;
  /**
   * The longest window that the file may be opened with. The question and the answer share it. A course needs about
   * 20,000 tokens for one part (windowTokens in own-course/estimate.ts).
   * Rows without a long-window measurement here stay at 4,096 so the maker does not try a course on them.
   */
  mostTokens: number;
  /**
   * 'current': offered. 'retired': runs where it is on the device, is not offered, and Settings offers the row
   * that follows it. 'try': offered only behind the words "not tested on this kind of device".
   * 'waiting': a new file that the bench has not passed yet. Nobody is offered it.
   */
  standing: 'current' | 'retired' | 'try' | 'waiting';
  /** For 'retired': the pack that takes its place. */
  next?: string;
}

const GB = 1_000_000_000;

export const DEVICE_MODELS: readonly DeviceModel[] = [
  {
    // Measured 2026-12-27 on Radeon 780M: passed 4,096 / 16,384 / 24,576 / 32,768 tokens; peak 3.82 GB graphics memory.
    packId: 'lm-gemma-4-e4b-gpu',
    enginePackId: 'engine-litert',
    file: 'gemma-4-E4B-it-gpu.litertlm',
    sha256: '06ae3ca30bb4d7f98b4a34444cf67d31ce822d71af91de7ad5b3f808d4508e2a',
    runtime: 'litert',
    family: 'gemma-4-e4b',
    cls: 'small',
    bytes: 3_357_796_980,
    memoryBytes: 3_820_000_000,
    mostTokens: 32_768,
    standing: 'current',
  },
  {
    // Replaced by lm-gemma-4-e4b-gpu. Measured 2026-12-27 on Radeon 780M: passed up to 24,576 tokens (3.30 GB peak), broke at 32,768.
    packId: 'lm-gemma-4-e4b-web',
    enginePackId: 'engine-litert',
    file: 'gemma-4-E4B-it-web.litertlm',
    sha256: '3904d826d5dddd25ea173e85204caec09e68ba038116e9b992b69cbdc94f57a0',
    runtime: 'litert',
    family: 'gemma-4-e4b',
    cls: 'small',
    bytes: 2_969_059_328,
    memoryBytes: 3_300_000_000,
    mostTokens: 24_576,
    standing: 'retired',
    next: 'lm-gemma-4-e4b-gpu',
  },
  {
    packId: 'lm-gemma-4-e4b-gguf',
    enginePackId: 'engine-wllama',
    file: 'gemma-4-E4B-it-qat-UD-Q4_K_XL.gguf',
    sha256: 'df0fd4ee07072c607c29a0a1cb4f98918426cca12f45a2776bdd6ee6d09a4de3',
    runtime: 'wllama',
    family: 'gemma-4-e4b',
    cls: 'small',
    bytes: 4_215_695_776,
    memoryBytes: 7 * GB,
    mostTokens: 4096,
    standing: 'current',
  },
  {
    // Measured 2026-12-27 on Radeon 780M: passed 4,096 / 16,384 / 24,576 / 32,768 tokens (29,425 input tokens); peak 8.47 GB graphics memory.
    packId: 'lm-gemma-4-12b-gpu',
    enginePackId: 'engine-litert',
    file: 'gemma-4-12B-it-gpu.litertlm',
    sha256: 'c5906aebced63602be5e2681b7df34a44eee222c9143fd7d296a6aa75967cf7d',
    runtime: 'litert',
    family: 'gemma-4-12b',
    cls: 'small',
    bytes: 6_410_108_448,
    memoryBytes: 8_470_000_000,
    mostTokens: 32_768,
    standing: 'current',
  },
  {
    // Nobody has run it on a phone in this project.
    packId: 'lm-gemma-4-e2b-gpu',
    enginePackId: 'engine-litert',
    file: 'gemma-4-E2B-it-gpu.litertlm',
    sha256: '3128b3d7ac7f261fce24d69fb25f1c6138be9abda54f54d6693c759564121396',
    runtime: 'litert',
    family: 'gemma-4-e2b',
    cls: 'small',
    bytes: 2_386_877_044,
    memoryBytes: null,
    mostTokens: 4096,
    standing: 'try',
  },
];

/** "gemma-4-E4B-it-gpu@06ae3ca3". null while the pin is not set. */
export function modelIdOf(model: Pick<DeviceModel, 'file' | 'sha256'>): string | null {
  if (model.sha256 === null) return null;
  return model.file.replace(/\.[a-z]+$/, '') + '@' + model.sha256.slice(0, 8);
}

// ───────────────────────── who is offered what ─────────────────────────

/**
 * 'first': the one line on a capable device, and the first row in Settings.
 * 'bigger': a second row in Settings, with its size and what it needs.
 * 'try': a row under "Try it", in Settings and on the device check page. The words say that it is not tested here.
 */
export interface DeviceOffer {
  packId: string;
  kind: 'first' | 'bigger' | 'try';
}

export const OFFER_RULES = {
  /** Reported memory from which the 12B file is a plain offer. Below it the graphics memory is a guess. */
  biggerFromGB: 32,
} as const;

const isOffered = ({ standing }: DeviceModel): boolean => standing === 'current' || standing === 'try';

/** The file of a family that is offered now. None while its row is 'waiting' or 'retired'. */
function offerOf({ family, runtime, kind }: Pick<DeviceModel, 'family' | 'runtime'> & Pick<DeviceOffer, 'kind'>): DeviceOffer[] {
  const model = DEVICE_MODELS.find((row) => row.family === family && row.runtime === runtime && isOffered(row));
  return model === undefined ? [] : [{ packId: model.packId, kind }];
}

/**
 * The offers of one device, the best first. Empty: this device gets no model file, and the tutor says so once.
 * A phone or tablet with WebGPU (tier 'b') gets the smallest file as a try, and nothing by itself.
 */
export function offersFor(capability: Pick<Capability, 'tier' | 'memoryGB'>): DeviceOffer[] {
  const { tier, memoryGB } = capability;
  if (tier === 'c') {
    const isBig = memoryGB !== null && memoryGB >= OFFER_RULES.biggerFromGB;
    return [
      ...offerOf({ family: 'gemma-4-e4b', runtime: 'litert', kind: 'first' }),
      ...offerOf({ family: 'gemma-4-12b', runtime: 'litert', kind: isBig ? 'bigger' : 'try' }),
    ];
  }
  if (tier === 'd') return offerOf({ family: 'gemma-4-e4b', runtime: 'wllama', kind: 'first' });
  if (tier === 'b') return offerOf({ family: 'gemma-4-e2b', runtime: 'litert', kind: 'try' });
  return [];
}

// ───────────────────────── rules ─────────────────────────

export const DEVICE_RULES = {
  /** One model in memory, over all tabs (the Web Lock LM_LOCK). A second one is loaded after the first is ended. */
  loadedAtOnce: 1,
  /** Model files on the disk at the same time. A third download first asks which one goes. */
  onDisk: 2,
  /** A model that is not asked anything goes out of memory after this, a talk keeps it longer. */
  idleMs: 5 * 60_000,
  talkIdleMs: 15 * 60_000,
  hiddenMs: 60_000,
  /**
   * The window of a question and a talk. A longer question opens the file again with all that it carries, which takes
   * as long as the first start, and the long window then stays until the model goes out of memory.
   */
  shortTokens: 4096,
  /** Failed loads or crashes within ten minutes after which a file stays off on this device until a tap. */
  failuresToStop: 2,
} as const;

/** The row of a model id. null: no file of ours has it. */
export function fileOf(modelId: string): DeviceModel | null {
  return DEVICE_MODELS.find((model) => modelIdOf(model) === modelId) ?? null;
}

/** Whether this device has what the engine of the file needs. The file itself may still be too much for it. */
export function canRun({ runtime }: Pick<DeviceModel, 'runtime'>, { webgpu, isolated }: Pick<Capability, 'webgpu' | 'isolated'>): boolean {
  return runtime === 'litert' ? webgpu : isolated;
}

/** The window for a question and its answer together: the short one where they fit into it, else all that the file carries. */
export function windowFor(tokens: number, mostTokens: number): number {
  const { shortTokens } = DEVICE_RULES;
  return tokens <= shortTokens ? Math.min(shortTokens, mostTokens) : mostTokens;
}

/**
 * Which installed file the device uses: the one the learner chose, else the biggest that has not failed here.
 * 'failed' holds the pack ids that DEVICE_RULES.failuresToStop has stopped.
 */
export function pickInstalled(opts: { installed: readonly string[]; chosen: string | null; failed: readonly string[] }): DeviceModel | null {
  const usable = DEVICE_MODELS.filter((model) => opts.installed.includes(model.packId) && !opts.failed.includes(model.packId));
  const chosen = usable.find((model) => model.packId === opts.chosen);
  if (chosen !== undefined) return chosen;
  return usable.toSorted((a, b) => b.bytes - a.bytes)[0] ?? null;
}
