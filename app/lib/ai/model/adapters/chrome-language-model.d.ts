/**
 * The Prompt API of Chrome 148 and Edge, which TypeScript does not know yet. The names start with "Chrome" as in
 * chrome-translator.d.ts. Chrome's text on it: developer.chrome.com/docs/ai/prompt-api
 */
interface ChromeText {
  type: 'text';
  languages: string[];
}

interface ChromeLanguageModelOptions {
  expectedInputs: ChromeText[];
  expectedOutputs: ChromeText[];
}

interface ChromePrompt {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface ChromePromptOptions {
  signal?: AbortSignal;
  /** A JSON schema. Chrome also shows it to the model. */
  responseConstraint?: import('#app/lib/json').JsonObject;
}

interface ChromeLanguageModelSession {
  promptStreaming(input: string, options?: ChromePromptOptions): ReadableStream<string>;
  destroy(): void;
}

interface ChromeLanguageModelApi {
  availability(options: ChromeLanguageModelOptions): Promise<ChromeAvailability>;
  create(
    options: ChromeLanguageModelOptions & {
      initialPrompts?: ChromePrompt[];
      signal?: AbortSignal;
      monitor?: (monitor: ChromeDownloadMonitor) => void;
    },
  ): Promise<ChromeLanguageModelSession>;
}

/** Missing in Firefox, Safari and WebView, and in every worker: ask `'LanguageModel' in globalThis` first. */
declare const LanguageModel: ChromeLanguageModelApi;
