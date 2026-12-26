/** The parts of a browser that the sync client touches, for a test. */

/** A working `localStorage`, new and empty. Answers the map behind it. */
export function installLocalStorage(): Map<string, string> {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
      key: (index: number) => [...values.keys()][index] ?? null,
      get length() {
        return values.size;
      },
    },
  });
  return values;
}

/** A page that can come online and come back to the front. */
export class FakePage {
  readonly #window = new EventTarget();
  readonly #document = Object.assign(new EventTarget(), { visibilityState: 'visible' });

  install(): void {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: this.#window });
    Object.defineProperty(globalThis, 'document', { configurable: true, value: this.#document });
  }

  remove(): void {
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'document');
  }

  goOnline(): void {
    this.#window.dispatchEvent(new Event('online'));
  }

  /** Another window was in front, and this page was visible beside it all the time. */
  focus(): void {
    this.#window.dispatchEvent(new Event('focus'));
  }

  show(visibilityState: 'visible' | 'hidden' = 'visible'): void {
    this.#document.visibilityState = visibilityState;
    this.#document.dispatchEvent(new Event('visibilitychange'));
  }
}
