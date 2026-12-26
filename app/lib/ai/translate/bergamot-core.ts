/**
 * The work inside the Bergamot worker, with the engine and the files passed in. It loads what a job needs and
 * keeps at most a few directions, because each one costs about 100 MB.
 */
import type { BergamotModule, BergamotOptions, TranslationModel } from '#app/vendor/bergamot/bergamot-translator.js';
import type { PairKey } from '#app/lib/lang';
import { withClock24 } from './clock';
import { EngineError } from './engine-error';
import type { BergamotReply, BergamotRequest, DirectionFiles } from './bergamot-protocol';

export interface BergamotPorts {
  load(options: BergamotOptions): BergamotModule;
  readFile(url: string): Promise<ArrayBuffer>;
}

const INITIAL_MEMORY = 41_943_040;
const ALIGNMENT = { model: 256, lex: 64, vocab: 64 };

/** The marian settings of the tested spike. int8shiftAlphaAll is the format of these model files. */
const MODEL_CONFIG = Object.entries({
  'beam-size': '1',
  normalize: '1.0',
  'word-penalty': '0',
  'max-length-break': '128',
  'mini-batch-words': '1024',
  workspace: '128',
  'max-length-factor': '2.0',
  'skip-cost': 'true',
  'cpu-threads': '0',
  quiet: 'true',
  'quiet-translation': 'true',
  'gemm-precision': 'int8shiftAlphaAll',
  alignment: 'soft',
})
  .map(([key, value]) => `${key}: ${value}\n`)
  .join('');

interface Engine {
  module: BergamotModule;
  service: InstanceType<BergamotModule['BlockingService']>;
}

function translateStep({ module, service }: Engine, model: TranslationModel, text: string): string {
  const texts = new module.VectorString();
  const options = new module.VectorResponseOptions();
  texts.push_back(text);
  options.push_back({ qualityScores: false, alignment: true, html: false });
  try {
    const responses = service.translate(model, texts, options);
    const translated = responses.get(0).getTranslatedText();
    responses.delete();
    return translated;
  } finally {
    texts.delete();
    options.delete();
  }
}

export interface BergamotCore {
  answer(request: BergamotRequest): Promise<BergamotReply>;
}

export function createBergamotCore(ports: BergamotPorts): BergamotCore {
  let engine: Promise<Engine> | null = null;
  /** In order of last use, the oldest first. */
  const models = new Map<PairKey, TranslationModel>();
  let queue: Promise<BergamotReply | null> = Promise.resolve(null);

  async function readPack(url: string): Promise<ArrayBuffer> {
    try {
      return await ports.readFile(url);
    } catch (error) {
      throw new EngineError('evicted', { cause: error });
    }
  }

  async function start(wasmUrl: string): Promise<Engine> {
    const wasmBinary = await readPack(wasmUrl);
    const module = await new Promise<BergamotModule>((resolve, reject) => {
      const loaded: BergamotModule = ports.load({
        INITIAL_MEMORY,
        wasmBinary,
        print: () => undefined,
        onAbort: (reason) => reject(new Error(`The engine stopped: ${reason}`)),
        onRuntimeInitialized: () => queueMicrotask(() => resolve(loaded)),
        // We send one sentence, so the engine must not split it again.
        getOrCreateSentenceSegmenter: () => ({ segment: (text) => [{ segment: text }] }),
      });
    });
    return { module, service: new module.BlockingService({ cacheSize: 0 }) };
  }

  async function loadModel(
    { module }: Engine,
    files: DirectionFiles,
    maxDirections: number,
  ): Promise<TranslationModel> {
    const known = models.get(files.direction);
    if (known !== undefined) {
      models.delete(files.direction);
      models.set(files.direction, known);
      return known;
    }
    // Delete before loading, so the peak of memory stays low.
    for (const [direction, model] of models) {
      if (models.size < maxDirections) break;
      model.delete();
      models.delete(direction);
    }
    const [model, lex, vocab] = await Promise.all(
      (['model', 'lex', 'vocab'] as const).map(async (part) => {
        const bytes = await readPack(files[part]);
        const memory = new module.AlignedMemory(bytes.byteLength, ALIGNMENT[part]);
        memory.getByteArrayView().set(new Uint8Array(bytes));
        return memory;
      }),
    );
    if (model === undefined || lex === undefined || vocab === undefined) throw new Error('A model file is missing');
    const vocabularies = new module.AlignedMemoryList();
    vocabularies.push_back(vocab);
    const made = new module.TranslationModel(files.from, files.to, MODEL_CONFIG, model, lex, vocabularies, null);
    models.set(files.direction, made);
    return made;
  }

  async function run({ id, wasmUrl, maxDirections, route, text }: BergamotRequest): Promise<BergamotReply> {
    try {
      engine ??= start(wasmUrl);
      const ready = await engine;
      const outputs: string[] = [];
      for (const files of route) {
        const model = await loadModel(ready, files, maxDirections);
        const middle = outputs.at(-1);
        outputs.push(translateStep(ready, model, middle === undefined ? text : withClock24(middle)));
      }
      const via = outputs.length > 1 ? (outputs[0] ?? null) : null;
      return { id, ok: true, text: outputs.at(-1) ?? text, via };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { id, ok: false, message, reason: error instanceof EngineError ? error.reason : null };
    }
  }

  return {
    // One job at a time: two loads side by side would pass the limit.
    answer(request) {
      const reply = queue.then(() => run(request));
      queue = reply;
      return reply;
    },
  };
}
