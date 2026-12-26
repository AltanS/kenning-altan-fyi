/**
 * The script that runs before the first paint. It is text, so no typechecker and
 * no bundler reads it, and it runs here in a vm context with a small page around it.
 *
 * What it does when the scripts of the app do not arrive is in `start-rescue.test.ts`.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { constants, createContext, Script } from 'node:vm';
import { z } from 'zod';

import { APP_SCREENS, hasTabBar } from '#app/lib/shell/contract';
import { DOCUMENT_FACTS_PLACEHOLDER, HEAD_SCRIPT, type DocumentFacts } from '#app/lib/shell/head-script';

interface PageOptions {
  /** What the server wrote into `data-server-lang`, or nothing for the app document. */
  serverLanguage?: string;
  cookie?: string;
  stored?: Record<string, string>;
  languages?: string[];
  isSystemDark?: boolean;
  /** A browser that blocks storage throws on every read. */
  isStorageBlocked?: boolean;
  pathname?: string;
  /** What the build wrote in. Without it the document is one of the dev server. */
  facts?: DocumentFacts;
  /** The places for a text in the frame, by the key of the text. */
  places?: string[];
}

interface Page {
  lang: string;
  isDark: boolean;
  themeColor: string | undefined;
  cookie: string;
  stored: Record<string, string>;
  zodConfig: object | undefined;
  events: string[];
  /** The attributes that the script has set on `<html>`. */
  marks: Record<string, string>;
  /** The texts in the places of the frame, by key. */
  texts: Record<string, string>;
}

interface WindowStub {
  matchMedia: () => { matches: boolean };
  addEventListener: (name: string) => void;
  __zod_globalConfig?: object;
}

/** Runs the script in a page and reads back what it did. */
function run({
  serverLanguage,
  cookie = '',
  stored = {},
  languages = ['en-US'],
  isSystemDark = false,
  isStorageBlocked = false,
  pathname = '/',
  facts,
  places = [],
}: PageOptions): Page {
  const store = new Map(Object.entries(stored));
  const classes = new Set<string>();
  const metas: Array<Map<string, string>> = [];
  const marks: Record<string, string> = {};
  const root = {
    lang: serverLanguage ?? 'en',
    getAttribute: (name: string) => (name === 'data-server-lang' ? (serverLanguage ?? null) : null),
    setAttribute: (name: string, value: string) => {
      marks[name] = value;
    },
    classList: { toggle: (name: string, isOn: boolean) => (isOn ? classes.add(name) : classes.delete(name)) },
  };
  const texts: Record<string, string> = {};
  const copyPlaces = places.map((key) => ({
    getAttribute: () => key,
    set textContent(text: string) {
      texts[key] = text;
    },
  }));
  const documentStub = {
    documentElement: root,
    cookie,
    readyState: 'complete',
    querySelector: () => null,
    querySelectorAll: () => copyPlaces,
    createElement: () => {
      const attributes = new Map<string, string>();
      metas.push(attributes);
      return { setAttribute: (name: string, value: string) => attributes.set(name, value) };
    },
    head: { appendChild: () => undefined },
  };
  const events: string[] = [];
  const guard = (): void => {
    if (isStorageBlocked) throw new Error('blocked');
  };
  const windowStub: WindowStub = {
    matchMedia: () => ({ matches: isSystemDark }),
    addEventListener: (name) => {
      events.push(name);
    },
  };
  const context = createContext({
    document: documentStub,
    window: windowStub,
    navigator: { languages },
    location: { pathname },
    localStorage: {
      getItem: (key: string) => {
        guard();
        return store.get(key) ?? null;
      },
      setItem: (key: string, value: string) => {
        guard();
        store.set(key, value);
      },
    },
  });
  const source = facts === undefined ? HEAD_SCRIPT : HEAD_SCRIPT.replace(DOCUMENT_FACTS_PLACEHOLDER, () => JSON.stringify(facts));
  new Script(source, { importModuleDynamically: constants.USE_MAIN_CONTEXT_DEFAULT_LOADER }).runInContext(context);
  return {
    lang: root.lang,
    isDark: classes.has('dark'),
    themeColor: metas[0]?.get('content'),
    cookie: documentStub.cookie,
    stored: Object.fromEntries(store),
    zodConfig: windowStub.__zod_globalConfig,
    events,
    marks,
    texts,
  };
}

interface TextsStub {
  common: { nav: { practice: string } };
  translate: { submit: string };
}

const textFile = (texts: TextsStub): string =>
  `data:text/javascript,${encodeURIComponent(`export default ${JSON.stringify(texts)}`)}`;

const FACTS: DocumentFacts = {
  version: 'abc',
  texts: {
    en: textFile({ common: { nav: { practice: 'Practice' } }, translate: { submit: 'Translate' } }),
    de: textFile({ common: { nav: { practice: 'Üben' } }, translate: { submit: 'Übersetzen' } }),
  },
};
const PLACES = ['common.nav.practice', 'translate.submit'];

const settled = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 20));
};

describe('the language of the app document', () => {
  it('is the cookie, before the stored copy and the browser', () => {
    const page = run({ cookie: 'a=1; translate-language=de', stored: { 'translate-language': 'en' }, languages: ['en'] });
    assert.equal(page.lang, 'de');
    assert.equal(page.cookie, 'a=1; translate-language=de', 'a choice that is there is not written again');
  });

  it('is the stored copy when the browser has dropped the cookie, and the cookie comes back', () => {
    const page = run({ stored: { 'translate-language': 'de' }, languages: ['en'] });
    assert.equal(page.lang, 'de');
    assert.match(page.cookie, /^translate-language=de; path=\/; max-age=31536000; SameSite=Lax$/);
  });

  it('is the first language of the browser that we have, on a first visit', () => {
    assert.equal(run({ languages: ['fr-FR', 'de-AT', 'en'] }).lang, 'de');
    assert.equal(run({ languages: ['fr'] }).lang, 'en');
  });

  it('ignores a value that is no language of ours', () => {
    assert.equal(run({ cookie: 'translate-language=xx"><script>', languages: ['de'] }).lang, 'de');
  });
});

describe('the texts of the static frame', () => {
  it('are asked for in the language of the page and written into their places', async () => {
    const page = run({ facts: FACTS, languages: ['de'], places: PLACES });
    await settled();
    assert.deepEqual(page.texts, { 'common.nav.practice': 'Üben', 'translate.submit': 'Übersetzen' });
  });

  it('leave a place empty when there is no such text, and never write a key on the screen', async () => {
    const page = run({ facts: FACTS, places: ['common.nav.gone', 'gone.nav.practice', 'translate.submit'] });
    await settled();
    assert.deepEqual(page.texts, { 'translate.submit': 'Translate' });
  });

  it('break nothing when their file is gone', async () => {
    const gone = 'data:text/javascript,throw new Error("gone")';
    const page = run({ facts: { version: 'abc', texts: { en: gone, de: gone } }, places: PLACES });
    await settled();
    assert.deepEqual(page.texts, {});
    assert.equal(page.lang, 'en');
  });

  it('are nothing for a server page, which has its text, and for the dev server, which has no such file', async () => {
    const pages = [run({ facts: FACTS, serverLanguage: 'de', places: PLACES }), run({ places: PLACES })];
    await settled();
    assert.deepEqual(pages.map((page) => page.texts), [{}, {}]);
  });
});

describe('what the frame knows about the address', () => {
  it('is that a device was never here, and nothing else counts as the first time', () => {
    const start = (options: PageOptions): string | undefined => run(options).marks['data-start'];
    assert.equal(start({}), 'first');
    assert.equal(start({ cookie: 'translate-language=en' }), 'again');
    assert.equal(start({ stored: { 'translate-language': 'en' } }), 'again');
    // A device of the last build: it wrote no language down, and its words are still to be moved.
    assert.equal(start({ stored: { 'kenning.persist-storage-asked': '1' } }), 'again');
  });

  it('is the box only on "/"', () => {
    for (const pathname of APP_SCREENS) {
      assert.equal('data-start' in run({ pathname }).marks, pathname === '/', pathname);
    }
  });

  it('is the tab bar, by the same rule as the app', () => {
    for (const pathname of APP_SCREENS) {
      assert.equal(run({ pathname }).marks['data-tabs'] !== 'none', hasTabBar(pathname), pathname);
    }
  });

  it('is nothing in a server page', () => {
    assert.deepEqual(run({ serverLanguage: 'en' }).marks, {});
  });
});

describe('the way out of a failed start', () => {
  it('is only in the app document, a server page shows its text without any script', () => {
    assert.ok(run({}).events.includes('unhandledrejection'));
    assert.ok(!run({ serverLanguage: 'de' }).events.includes('unhandledrejection'));
  });
});

describe('the language of a server document', () => {
  it('stays what the server wrote, and a first visit remembers it for the app', () => {
    const page = run({ serverLanguage: 'de', languages: ['en'] });
    assert.equal(page.lang, 'de');
    assert.match(page.cookie, /^translate-language=de;/);
    assert.equal(page.stored['translate-language'], 'de');
  });

  it('does not overwrite a choice', () => {
    assert.equal(run({ serverLanguage: 'en', cookie: 'translate-language=de' }).cookie, 'translate-language=de');
  });
});

describe('the theme', () => {
  it('follows the stored choice, and the system without one', () => {
    assert.equal(run({ stored: { theme: 'dark' } }).isDark, true);
    assert.equal(run({ stored: { theme: 'light' }, isSystemDark: true }).isDark, false);
    assert.equal(run({ isSystemDark: true }).isDark, true);
  });

  it('colours the bar of the browser with it', () => {
    assert.equal(run({ stored: { theme: 'dark' } }).themeColor, '#0a0a0a');
    assert.equal(run({}).themeColor, '#ffffff');
  });
});

describe('a browser that blocks storage', () => {
  it('still gets a language, a theme and the rest of the script', () => {
    const page = run({ isStorageBlocked: true, languages: ['de'], isSystemDark: true });
    assert.equal(page.lang, 'de');
    assert.equal(page.isDark, true);
    assert.deepEqual({ ...page.zodConfig }, { jitless: true });
  });
});

describe('the switch for zod', () => {
  it('is on the global that zod reads. If this fails after an upgrade, every page reports a policy violation', () => {
    const [, settings] = Object.entries(Object.getOwnPropertyDescriptors(globalThis)).find(([name]) => name === '__zod_globalConfig') ?? [];
    assert.equal(settings?.value, z.config());
  });
});
