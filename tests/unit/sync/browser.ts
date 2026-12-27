/** The parts of a browser that the sync client touches, for a test. */
import type { World } from '#app/lib/shell/document-info';
import type { DocumentRoot } from '#app/lib/shell/read-document-info';

/** A working `localStorage`, new and empty. Answers the map behind it. */
export function installLocalStorage(): Map<string, string> {
  return install('localStorage');
}

/** The same for `sessionStorage`. A new document of the tab still has it. */
export function installSessionStorage(): Map<string, string> {
  return install('sessionStorage');
}

function install(name: 'localStorage' | 'sessionStorage'): Map<string, string> {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, name, {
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

/** The page of a reader: a screen of the app, or one that the server writes, such as `/account`. */
export function installDocument(world: World): void {
  const documentElement: DocumentRoot = { lang: 'en', hasAttribute: (name) => world === 'server' && name === 'data-server-lang' };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { documentElement } });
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
