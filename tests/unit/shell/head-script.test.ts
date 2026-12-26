/**
 * The script that runs before the first paint. It is text, so no typechecker and
 * no bundler reads it, and it runs here in a vm context with a small page around it.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createContext, Script } from 'node:vm';
import { z } from 'zod';

import { HEAD_SCRIPT } from '#app/lib/shell/head-script';

interface PageOptions {
  /** What the server wrote into `data-server-lang`, or nothing for the app document. */
  serverLanguage?: string;
  cookie?: string;
  stored?: Record<string, string>;
  languages?: string[];
  isSystemDark?: boolean;
  /** A browser that blocks storage throws on every read. */
  isStorageBlocked?: boolean;
}

interface Page {
  lang: string;
  isDark: boolean;
  themeColor: string | undefined;
  cookie: string;
  stored: Record<string, string>;
  zodConfig: object | undefined;
  events: string[];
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
}: PageOptions): Page {
  const store = new Map(Object.entries(stored));
  const classes = new Set<string>();
  const metas: Array<Map<string, string>> = [];
  const root = {
    lang: serverLanguage ?? 'en',
    getAttribute: () => serverLanguage ?? null,
    classList: { toggle: (name: string, isOn: boolean) => (isOn ? classes.add(name) : classes.delete(name)) },
  };
  const documentStub = {
    documentElement: root,
    cookie,
    querySelector: () => null,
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
  new Script(HEAD_SCRIPT).runInContext(context);
  return {
    lang: root.lang,
    isDark: classes.has('dark'),
    themeColor: metas[0]?.get('content'),
    cookie: documentStub.cookie,
    stored: Object.fromEntries(store),
    zodConfig: windowStub.__zod_globalConfig,
    events,
  };
}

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
