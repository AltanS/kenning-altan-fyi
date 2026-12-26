/**
 * The app document loads itself again when its scripts did not arrive, once.
 *
 * Three ways to get this wrong: a reader who looks at an empty frame and is told
 * nothing, a page that loads itself for ever, and a page that reloads under a
 * reader's hands. The same cases run in a real Chrome before a release.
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
  __startFailed?: () => void;
  addEventListener: (name: string, listener: (event: ErrorEventStub) => void) => void;
}

/** What the script does with an element, and nothing else. */
class ElementStub {
  id = '';
  type = '';
  textContent = '';
  readonly style = { cssText: '' };
  readonly children: ElementStub[] = [];
  click = (): void => undefined;

  setAttribute(): void {}
  appendChild(child: ElementStub): void {
    this.children.push(child);
  }
  addEventListener(_name: string, listener: () => void): void {
    this.click = listener;
  }
}

/** One tab. Its session storage outlives a reload, its page does not. */
class Tab {
  readonly session = new Map<string, string>();
  readonly isStorageBlocked: boolean;
  isServerThere = true;
  reloads = 0;

  constructor({ isStorageBlocked = false } = {}) {
    this.isStorageBlocked = isStorageBlocked;
  }

  open({ version = 'build-1', language = 'en', hasWorker = false } = {}): Page {
    return new Page({ tab: this, version, language, hasWorker });
  }
}

interface PageOptions {
  tab: Tab;
  version: string;
  language: string;
  hasWorker: boolean;
}

class Page {
  readonly window: WindowStub;
  /** Questions to the server. */
  asked = 0;
  private readonly body = new ElementStub();
  private readonly timers: Array<() => void> = [];
  private readonly listeners = new Map<string, (event: ErrorEventStub) => void>();

  constructor({ tab, version, language, hasWorker }: PageOptions) {
    this.window = {
      addEventListener: (name, listener) => {
        this.listeners.set(name, listener);
      },
    };
    const guard = (): void => {
      if (tab.isStorageBlocked) throw new Error('blocked');
    };
    const context = createContext({
      version,
      chosen: language,
      window: this.window,
      document: {
        body: this.body,
        createElement: () => new ElementStub(),
        getElementById: (id: string) => this.body.children.find((child) => child.id === id) ?? null,
      },
      navigator: { serviceWorker: { controller: hasWorker ? {} : null } },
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
      fetch: async () => {
        this.asked += 1;
        if (!tab.isServerThere) throw new TypeError('no line');
        return { ok: true };
      },
      setTimeout: (run: () => void) => this.timers.push(run),
    });
    new Script(START_RESCUE).runInContext(context);
  }

  /** A file fails, and everything that follows from it happens, up to the next wait. */
  async fails(name = 'error', target: ErrorEventStub['target'] = SCRIPT): Promise<void> {
    this.listeners.get(name)?.({ target });
    await settled();
  }

  /** One wait is over. */
  async waits(): Promise<void> {
    for (const run of this.timers.splice(0)) run();
    await settled();
  }

  /** Every notice on the page: the sentence, and the button. */
  get notices(): { sentence: string | undefined; button: string | undefined; press: () => void }[] {
    return this.body.children.map(({ children: [sentence, button] }) => ({
      sentence: sentence?.textContent,
      button: button?.textContent,
      press: () => button?.click(),
    }));
  }
}

const SCRIPT = { tagName: 'SCRIPT' };

const settled = async (): Promise<void> => {
  await new Promise((resolve) => setImmediate(resolve));
};

describe('a start whose scripts did not arrive', () => {
  it('loads the page again, also when only the last import failed', async () => {
    for (const name of ['error', 'unhandledrejection']) {
      const tab = new Tab();
      const page = tab.open();
      await page.fails(name);
      assert.equal(tab.reloads, 1, name);
      assert.deepEqual(page.notices, []);
    }
  });

  it('loads the page again when the entry says that a file it waits for is missing', async () => {
    const tab = new Tab();
    const page = tab.open();
    page.window.__startFailed?.();
    await settled();
    assert.equal(tab.reloads, 1);
  });

  it('asks for one reload when many files fail', async () => {
    const tab = new Tab();
    const page = tab.open();
    await page.fails();
    await page.fails();
    await page.fails('unhandledrejection');
    assert.equal(tab.reloads, 1);
  });

  it('says it with a button when the reload did not help, and never loads itself again', async () => {
    const tab = new Tab();
    await tab.open().fails();
    for (const _load of [1, 2, 3]) {
      const page = tab.open();
      await page.fails();
      await page.fails();
      await page.waits();
      assert.equal(tab.reloads, 1);
      assert.equal(page.notices.length, 1);
      assert.equal(page.notices[0]?.sentence, 'Some files of this page did not arrive.');
    }
  });

  it('gives the reader the reload in that sentence, in the language of the page', async () => {
    const tab = new Tab();
    await tab.open().fails();
    const page = tab.open({ language: 'de' });
    await page.fails();
    assert.equal(page.notices[0]?.sentence, 'Einige Dateien dieser Seite sind nicht angekommen.');
    assert.equal(page.notices[0]?.button, 'Neu laden');
    page.notices[0]?.press();
    assert.equal(tab.reloads, 2);
  });

  it('loads itself again for a newer build, and stops when two builds take turns', async () => {
    const tab = new Tab();
    for (const version of ['build-1', 'build-2', 'build-1', 'build-2', 'build-1']) await tab.open({ version }).fails();
    assert.equal(tab.reloads, 2);
  });

  it('never loads itself again when the browser blocks storage, and says it at once', async () => {
    const tab = new Tab({ isStorageBlocked: true });
    const page = tab.open();
    await page.fails();
    await page.waits();
    assert.equal(tab.reloads, 0);
    assert.equal(page.notices.length, 1);
  });

  it('treats a list it cannot read as none kept, and still says it', async () => {
    const tab = new Tab();
    tab.session.set('kenning.reloaded-for', '{broken');
    const page = tab.open();
    await page.fails();
    assert.equal(tab.reloads, 0);
    assert.equal(page.notices.length, 1);
  });
});

describe('a start without a line', () => {
  it('does not reload into the error page of the browser, and comes up when the line is back', async () => {
    const tab = new Tab();
    tab.isServerThere = false;
    const page = tab.open();
    await page.fails();
    assert.equal(tab.reloads, 0);
    assert.equal(page.notices.length, 1);

    tab.isServerThere = true;
    await page.waits();
    assert.equal(tab.reloads, 1);
  });

  it('stops asking, and the sentence stays', async () => {
    const tab = new Tab();
    tab.isServerThere = false;
    const page = tab.open();
    await page.fails();
    for (const _wait of Array.from({ length: 20 })) await page.waits();
    assert.equal(page.asked, 5);
    assert.equal(tab.reloads, 0);
    assert.equal(page.notices.length, 1);
  });

  it('asks nobody when a service worker holds the page, because that one answers', async () => {
    const tab = new Tab();
    tab.isServerThere = false;
    const page = tab.open({ hasWorker: true });
    await page.fails();
    assert.equal(page.asked, 0);
    assert.equal(tab.reloads, 1);
  });
});

describe('a page that must not be reloaded', () => {
  it('is one where the app came up while the server was asked', async () => {
    const tab = new Tab();
    tab.isServerThere = false;
    const page = tab.open();
    await page.fails();
    tab.isServerThere = true;
    page.window.__appStarted = true;
    await page.waits();
    assert.equal(tab.reloads, 0);
  });

  it('is one where the app runs and a later file fails', async () => {
    const tab = new Tab();
    const page = tab.open();
    page.window.__appStarted = true;
    await page.fails();
    assert.equal(tab.reloads, 0);
    assert.deepEqual(page.notices, []);
  });

  it('is one that only lost a picture', async () => {
    const tab = new Tab();
    const page = tab.open();
    await page.fails('error', { tagName: 'LINK' });
    assert.equal(tab.reloads, 0);
    assert.deepEqual(page.notices, []);
  });
});
