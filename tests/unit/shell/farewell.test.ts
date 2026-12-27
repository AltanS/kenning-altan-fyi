/**
 * What the app says to a reader who has just left their account. The page where it happened is often gone by
 * then, so the message must live through a new document, and be said once.
 */
import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import i18n from '#app/i18n/i18n';
import type { Farewell } from '#app/lib/shell/farewell';
import { installSessionStorage } from '../sync/browser';

interface Said {
  text: string;
  isError: boolean;
  staysOpen: boolean;
}

const reported: unknown[] = [];
mock.module('#app/lib/report-error', { namedExports: { reportError: (cause: unknown) => void reported.push(cause) } });
const said: Said[] = [];
const saidAs = (isError: boolean) => (text: string, { duration }: { duration: number }) =>
  void said.push({ text, isError, staysOpen: duration === Infinity });
const toast = Object.assign(saidAs(false), { error: saidAs(true) });
mock.module('#app/lib/shell/late-toast', { namedExports: { withToast: (show: (value: typeof toast) => void) => show(toast) } });

const { sayFarewell, sayWaitingFarewell } = await import('#app/lib/shell/farewell');

let storage: Map<string, string>;
beforeEach(async () => {
  storage = installSessionStorage();
  said.length = 0;
  reported.length = 0;
  await i18n.changeLanguage('en');
});

const ALL = {
  'signed-out': { text: 'You are signed out. Your words are still in this browser.', isError: false, staysOpen: false },
  'signed-out-words-deleted': {
    text: 'You are signed out. Your words are deleted from this browser. What is in your account stays there.',
    isError: false,
    staysOpen: false,
  },
  'signed-out-words-still-here': {
    text: 'You are signed out, but your words are still in this browser. You can delete them here, under "Your data".',
    isError: true,
    staysOpen: true,
  },
  'account-deleted': { text: 'Your account is deleted. Everything on this device is still here.', isError: false, staysOpen: true },
  'account-deleted-with-words': { text: 'Your account is deleted, and so are your words on this device.', isError: false, staysOpen: true },
  'account-deleted-words-still-here': {
    text: 'Your account is deleted, but your words are still on this device. Delete them in Settings.',
    isError: true,
    staysOpen: true,
  },
} as const satisfies Record<Farewell, Said>;

function refuse(): never {
  throw new DOMException('no storage here', 'SecurityError');
}

const FAREWELLS = ['signed-out', 'signed-out-words-deleted', 'signed-out-words-still-here', 'account-deleted', 'account-deleted-with-words', 'account-deleted-words-still-here'] as const;

describe('a farewell', () => {
  for (const farewell of FAREWELLS) {
    it(`says what became of the account and of the words: ${farewell}`, () => {
      sayFarewell({ farewell, isNewDocument: false });
      assert.deepEqual(said, [ALL[farewell]]);
    });
  }

  it('is said at once when the page goes on, and not again on the next one', () => {
    sayFarewell({ farewell: 'signed-out', isNewDocument: false });
    sayWaitingFarewell();
    assert.equal(said.length, 1);
  });

  it('waits for the next document when this one ends, and is said there once', () => {
    sayFarewell({ farewell: 'account-deleted', isNewDocument: true });
    assert.deepEqual(said, []);
    sayWaitingFarewell();
    sayWaitingFarewell();
    assert.deepEqual(said, [ALL['account-deleted']]);
    assert.equal(storage.size, 0);
  });

  it('is said in the language of the page where it is read', async () => {
    sayFarewell({ farewell: 'account-deleted', isNewDocument: true });
    await i18n.changeLanguage('de');
    sayWaitingFarewell();
    assert.match(said[0]?.text ?? '', /^Dein Konto wurde gelöscht\./);
  });

  it('says nothing when nobody left, and nothing about a name that this build does not know', () => {
    sayWaitingFarewell();
    sayFarewell({ farewell: 'signed-out', isNewDocument: true });
    for (const key of storage.keys()) storage.set(key, 'left-for-the-moon');
    sayWaitingFarewell();
    assert.deepEqual([said, reported], [[], []]);
    assert.equal(storage.size, 0);
  });

  it('is said by the layout of the app, which every way out of an account leads to', () => {
    // The layout runs only in a browser. Without this call the message would wait for ever.
    assert.match(readFileSync(new URL('../../../app/routes/_app.tsx', import.meta.url), 'utf8'), /useEffect\(\(\) => \{[^}]*sayWaitingFarewell\(\)/);
  });

  it('is lost, and holds nothing up, in a browser that keeps nothing', () => {
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get: refuse });
    sayFarewell({ farewell: 'signed-out', isNewDocument: true });
    sayWaitingFarewell();
    assert.deepEqual(said, []);
    assert.equal(reported.length, 1);
  });
});
