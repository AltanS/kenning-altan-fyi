/**
 * The services of the page, before their code is there.
 *
 * The engines, the pack client and the planner are the largest part of the app,
 * and nothing on the first screen needs them to be drawn. So the screen gets this
 * stand-in, and every call waits for the real ones, which come after the first
 * text (`lib/shell/late-part.ts`).
 *
 * TWO CALLS CANNOT WAIT, because a screen makes them while it draws. The language
 * of a text is found without any engine, so that code is here from the start. And
 * while nobody knows whether the word list comes, `lexicon` has not answered yet,
 * so nobody asks.
 */
import { detectLanguage } from '#app/lib/ai/detect';
import type { PageServices } from '#app/lib/page/services';
import { reportError } from '#app/lib/report-error';

export function latePageServices(load: () => Promise<PageServices>): PageServices {
  let services: PageServices | null = null;
  const real = async (): Promise<PageServices> => {
    services ??= await load();
    return services;
  };
  return {
    detect: detectLanguage,
    translator: {
      status: async (...asked) => (await real()).translator.status(...asked),
      prepare: async (...asked) => (await real()).translator.prepare(...asked),
      translate: async (...asked) => (await real()).translator.translate(...asked),
      second: async (...asked) => (await real()).translator.second(...asked),
    },
    speech: {
      localVoices: async (...asked) => (await real()).speech.localVoices(...asked),
      speak: async (...asked) => (await real()).speech.speak(...asked),
      // Nothing speaks before the code that speaks is there.
      cancel: () => services?.speech.cancel(),
    },
    // Its readers know a list or none, and no failure.
    lexicon: async () => {
      try {
        return await (await real()).lexicon();
      } catch (cause) {
        reportError(cause, { operation: 'look-up-word', source: 'list' });
        return null;
      }
    },
    isLexiconComing: () => services?.isLexiconComing() ?? false,
    course: async (...asked) => (await real()).course(...asked),
    lookUp: async (...asked) => (await real()).lookUp(...asked),
    planToday: async (...asked) => (await real()).planToday(...asked),
  };
}
