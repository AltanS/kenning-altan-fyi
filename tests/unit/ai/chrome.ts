/** A fake of Chrome's Translator that notes the order of its calls. */
export function fakeChrome({
  availability = 'available',
  failures = [],
  stale = 0,
}: {
  availability?: 'unavailable' | 'downloadable' | 'downloading' | 'available';
  /** Names of the errors of the next calls of create. */
  failures?: string[];
  /** How many calls of translate find the object destroyed. */
  stale?: number;
} = {}) {
  const log: string[] = [];
  const argumentCounts: number[] = [];
  const pending = [...failures];
  let staleCalls = stale;
  const api: ChromeTranslatorApi = {
    availability: async () => availability,
    create({ sourceLanguage, targetLanguage, monitor }) {
      log.push(`create ${sourceLanguage}-${targetLanguage}`);
      const failure = pending.shift();
      if (failure !== undefined) return Promise.reject(new DOMException('no', failure));
      monitor?.({
        addEventListener: (_type, listener) => queueMicrotask(() => listener({ loaded: 0.5 })),
      });
      const object: ChromeTranslatorObject = {
        async translate(...args: [string]) {
          argumentCounts.push(args.length);
          if (staleCalls > 0) {
            staleCalls -= 1;
            throw new DOMException('destroyed', 'InvalidStateError');
          }
          log.push(`translate ${args[0]}`);
          return `${targetLanguage}(${args[0]})`;
        },
        destroy: () => void log.push('destroy'),
      };
      return new Promise((resolve) => setImmediate(() => resolve(object)));
    },
  };
  return { api, log, argumentCounts };
}
