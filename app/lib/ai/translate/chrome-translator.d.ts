/**
 * Chrome's Translator API, which TypeScript does not know yet. Our own contract also has a type `Translator`:
 * these names start with "Chrome" so the two are never mixed.
 */
interface ChromeTranslatorPair {
  sourceLanguage: string;
  targetLanguage: string;
}

type ChromeAvailability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface ChromeDownloadMonitor {
  addEventListener(type: 'downloadprogress', listener: (event: { loaded: number }) => void): void;
}

interface ChromeTranslatorObject {
  translate(text: string): Promise<string>;
  destroy(): void;
}

interface ChromeTranslatorApi {
  availability(pair: ChromeTranslatorPair): Promise<ChromeAvailability>;
  create(
    options: ChromeTranslatorPair & { monitor?: (monitor: ChromeDownloadMonitor) => void },
  ): Promise<ChromeTranslatorObject>;
}

/** Missing in Firefox, Safari, WebView and in workers: ask `'Translator' in globalThis` first. */
declare const Translator: ChromeTranslatorApi;
