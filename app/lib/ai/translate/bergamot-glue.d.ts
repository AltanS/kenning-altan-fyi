/**
 * Types for the generated Bergamot glue in app/vendor/bergamot, which carries none of its own. Only what we call.
 */
declare module '#app/vendor/bergamot/bergamot-translator.js' {
  export interface EmbindObject {
    delete(): void;
  }
  export interface AlignedMemory {
    getByteArrayView(): { set(bytes: Uint8Array): void };
  }
  export interface EmbindVector<Item> extends EmbindObject {
    push_back(item: Item): void;
  }
  export interface BergamotResponses extends EmbindObject {
    get(index: number): { getTranslatedText(): string };
  }
  export interface ResponseOptions {
    qualityScores: boolean;
    alignment: boolean;
    html: boolean;
  }
  export type TranslationModel = EmbindObject;

  export interface BergamotModule {
    /** The whole memory of the engine. It only grows. */
    HEAP8: Int8Array;
    AlignedMemory: new (bytes: number, alignment: number) => AlignedMemory;
    AlignedMemoryList: new () => EmbindVector<AlignedMemory>;
    TranslationModel: new (
      from: string,
      to: string,
      config: string,
      model: AlignedMemory,
      lexicalShortlist: AlignedMemory,
      vocabularies: EmbindVector<AlignedMemory>,
      qualityModel: null,
    ) => TranslationModel;
    BlockingService: new (options: { cacheSize: number }) => {
      translate(
        model: TranslationModel,
        texts: EmbindVector<string>,
        options: EmbindVector<ResponseOptions>,
      ): BergamotResponses;
    };
    VectorString: new () => EmbindVector<string>;
    VectorResponseOptions: new () => EmbindVector<ResponseOptions>;
  }

  export interface BergamotOptions {
    INITIAL_MEMORY: number;
    wasmBinary: ArrayBuffer;
    print(line: string): void;
    onAbort(reason: string): void;
    onRuntimeInitialized(): void;
    getOrCreateSentenceSegmenter(lang: string): { segment(text: string): { segment: string }[] };
  }

  export function loadBergamot(options: BergamotOptions): BergamotModule;
}
