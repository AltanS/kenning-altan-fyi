/**
 * The work inside the Bergamot worker, with the engine and the files passed in. A worker serves one route: it loads
 * the models of its directions before the first translation and never loads or deletes one after that.
 *
 * A model that is loaded into memory which a translation has used already can end a later translation with
 * "memory access out of bounds". This is a fault inside the engine build. It was measured and not read in its code:
 * 15 of 18,000 jobs failed when the second model of a route was loaded after the first one had translated, and none
 * when both were loaded first. So the client gives another route a new worker, whose memory nothing has used.
 */
import type { BergamotModule, BergamotOptions, TranslationModel } from '#app/vendor/bergamot/bergamot-translator.js';
import { PackFileMissing } from '#app/lib/packs/read';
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

interface Loaded extends Engine {
  /** In the order of the route. */
  models: TranslationModel[];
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
  let loaded: { route: string; ready: Promise<Loaded> } | null = null;
  let queue: Promise<BergamotReply | null> = Promise.resolve(null);

  async function readPack(url: string): Promise<ArrayBuffer> {
    try {
      return await ports.readFile(url);
    } catch (error) {
      // Only a file that is not there is gone. Any other failure to read it is not mended by a new download.
      if (error instanceof PackFileMissing) throw new EngineError('evicted', { cause: error });
      throw error;
    }
  }

  async function start(wasmUrl: string): Promise<Engine> {
    const wasmBinary = await readPack(wasmUrl);
    const module = await new Promise<BergamotModule>((resolve, reject) => {
      const made: BergamotModule = ports.load({
        INITIAL_MEMORY,
        wasmBinary,
        print: () => undefined,
        onAbort: (reason) => reject(new Error(`The engine stopped: ${reason}`)),
        onRuntimeInitialized: () => queueMicrotask(() => resolve(made)),
        // We send one sentence, so the engine must not split it again.
        getOrCreateSentenceSegmenter: () => ({ segment: (text) => [{ segment: text }] }),
      });
    });
    return { module, service: new module.BlockingService({ cacheSize: 0 }) };
  }

  async function loadModel({ module }: Engine, files: DirectionFiles): Promise<TranslationModel> {
    const [modelBytes, lexBytes, vocabBytes] = await Promise.all([
      readPack(files.model),
      readPack(files.lex),
      readPack(files.vocab),
    ]);
    // Allocated after all three are read, so the same files always lie the same way in the memory of the engine.
    const place = (bytes: ArrayBuffer, alignment: number) => {
      const memory = new module.AlignedMemory(bytes.byteLength, alignment);
      memory.getByteArrayView().set(new Uint8Array(bytes));
      return memory;
    };
    const model = place(modelBytes, ALIGNMENT.model);
    const lex = place(lexBytes, ALIGNMENT.lex);
    const vocabularies = new module.AlignedMemoryList();
    vocabularies.push_back(place(vocabBytes, ALIGNMENT.vocab));
    return new module.TranslationModel(files.from, files.to, MODEL_CONFIG, model, lex, vocabularies, null);
  }

  async function load(wasmUrl: string, route: DirectionFiles[]): Promise<Loaded> {
    const engine = await start(wasmUrl);
    const models: TranslationModel[] = [];
    for (const files of route) models.push(await loadModel(engine, files));
    return { ...engine, models };
  }

  async function run({ id, wasmUrl, route, text }: BergamotRequest): Promise<BergamotReply> {
    try {
      const asked = route.map((files) => files.direction).join(' ');
      loaded ??= { route: asked, ready: load(wasmUrl, route) };
      if (loaded.route !== asked) throw new Error(`This worker translates ${loaded.route}, not ${asked}`);
      const engine = await loaded.ready;
      const outputs: string[] = [];
      for (const model of engine.models) {
        const middle = outputs.at(-1);
        outputs.push(translateStep(engine, model, middle === undefined ? text : withClock24(middle)));
      }
      const via = outputs.length > 1 ? (outputs[0] ?? null) : null;
      return { id, ok: true, text: outputs.at(-1) ?? text, via, heapBytes: engine.module.HEAP8.byteLength };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { id, ok: false, message, reason: error instanceof EngineError ? error.reason : null };
    }
  }

  return {
    // One job at a time: the engine does one translation at once.
    answer(request) {
      const reply = queue.then(() => run(request));
      queue = reply;
      return reply;
    },
  };
}
