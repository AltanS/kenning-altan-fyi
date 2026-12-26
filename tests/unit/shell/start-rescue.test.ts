/**
 * The app document loads itself again when its scripts did not arrive.
 *
 * Two ways to get this wrong: a reader who looks at an empty frame for ever, and
 * a page that reloads under a reader's hands or without a pause.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createContext, Script } from 'node:vm';

import { START_RESCUE } from '#app/lib/shell/start-rescue';

interface ErrorEventStub {
  target: { tagName?: string };
}

interface WindowStub {
  __appStarted?: boolean;
  addEventListener: (name: string, listener: (event: ErrorEventStub) => void) => void;
}

/** One tab. Its session storage outlives a reload, its page does not. */
class Tab {
  readonly session = new Map<string, string>();
  readonly isStorageBlocked: boolean;
  reloads = 0;

  constructor({ isStorageBlocked = false } = {}) {
    this.isStorageBlocked = isStorageBlocked;
  }

  open(): Page {
    return new Page(this);
  }
}

class Page {
  readonly timers: Array<{ run: () => void; ms: number }> = [];
  readonly window: WindowStub;
  private readonly listeners = new Map<string, (event: ErrorEventStub) => void>();

  constructor(tab: Tab) {
    this.window = {
      addEventListener: (name, listener) => {
        this.listeners.set(name, listener);
      },
    };
    const guard = (): void => {
      if (tab.isStorageBlocked) throw new Error('blocked');
    };
    const context = createContext({
      window: this.window,
      sessionStorage: {
        getItem: (key: string) => {
          guard();
          return tab.session.get(key) ?? null;
        },
        setItem: (key: string, value: string) => {
          guard();
          tab.session.set(key, value);
        },
      },
      location: {
        reload: () => {
          tab.reloads += 1;
        },
      },
      setTimeout: (run: () => void, ms: number) => this.timers.push({ run, ms }),
    });
    new Script(START_RESCUE).runInContext(context);
  }

  fails(name: string, target: ErrorEventStub['target'] = {}): void {
    this.listeners.get(name)?.({ target });
  }

  /** The waits it asked for. Every one of them ends. */
  letTimePass(): number[] {
    const waits = this.timers.map((timer) => timer.ms);
    for (const timer of this.timers) timer.run();
    return waits;
  }
}

const SCRIPT = { tagName: 'SCRIPT' };

describe('a start whose scripts did not arrive', () => {
  it('loads the page again, also when only the last import failed', () => {
    for (const name of ['error', 'unhandledrejection']) {
      const tab = new Tab();
      const page = tab.open();
      page.fails(name, SCRIPT);
      page.letTimePass();
      assert.equal(tab.reloads, 1, name);
    }
  });

  it('waits longer each time, and asks for one reload when many files fail', () => {
    const tab = new Tab();
    const waits = [1, 2, 3, 4].map(() => {
      const page = tab.open();
      page.fails('error', SCRIPT);
      page.fails('error', SCRIPT);
      return page.letTimePass();
    });
    assert.deepEqual(waits, [[1000], [3000], [10_000], [10_000]]);
    assert.equal(tab.reloads, 4);
  });

  it('waits the longest when the browser blocks storage, so it cannot loop fast', () => {
    const page = new Tab({ isStorageBlocked: true }).open();
    page.fails('error', SCRIPT);
    assert.deepEqual(page.letTimePass(), [10_000]);
  });
});

describe('a page that must not be reloaded', () => {
  it('is one where the app came up during the wait', () => {
    const tab = new Tab();
    const page = tab.open();
    page.fails('error', SCRIPT);
    page.window.__appStarted = true;
    page.letTimePass();
    assert.equal(tab.reloads, 0);
  });

  it('is one where the app runs and a later file fails', () => {
    const page = new Tab().open();
    page.window.__appStarted = true;
    page.fails('error', SCRIPT);
    assert.deepEqual(page.letTimePass(), []);
  });

  it('is one that only lost a picture', () => {
    const page = new Tab().open();
    page.fails('error', { tagName: 'LINK' });
    assert.deepEqual(page.letTimePass(), []);
  });
});
