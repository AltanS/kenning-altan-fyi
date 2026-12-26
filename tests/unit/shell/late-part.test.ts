/**
 * What comes after the first text.
 *
 * Two ways to get this wrong: a part that starts too early costs every visitor the
 * first second, and a part that never comes is a button without a menu. A file
 * that a deploy has taken away must end in the ribbon, and never in a reload while
 * somebody types.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { PageServices } from '#app/lib/page/services';

const Menu = (): null => null;

const settled = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 80));
};

/** The page: one attribute on `<html>`, and a browser without `requestIdleCallback`. */
const marks = new Map([['data-start', 'first']]);
const real = { window: Object.getOwnPropertyDescriptor(globalThis, 'window'), document: Object.getOwnPropertyDescriptor(globalThis, 'document') };

before(() => {
  Object.defineProperty(globalThis, 'window', { value: {}, configurable: true });
  Object.defineProperty(globalThis, 'document', {
    value: { documentElement: { getAttribute: (name: string) => marks.get(name) ?? null, removeAttribute: (name: string) => marks.delete(name) } },
    configurable: true,
  });
});
after(() => {
  for (const [name, descriptor] of Object.entries(real)) {
    if (descriptor === undefined) Reflect.deleteProperty(globalThis, name);
    if (descriptor !== undefined) Object.defineProperty(globalThis, name, descriptor);
  }
});

const { announceFirstText, latePart, loadLate } = await import('#app/lib/shell/late-part');
const { isPartMissing } = await import('#app/lib/shell/missing-part');
const { latePageServices } = await import('#app/lib/page/late-services');
const { setErrorReporter } = await import('#app/lib/report-error');

describe('a late part', () => {
  let loads = 0;
  const loadCounted = loadLate(async () => {
    loads += 1;
    return 'there';
  });

  it('waits for the first text, and then comes once for everybody', async () => {
    const asked = [loadCounted(), loadCounted()];
    await settled();
    assert.equal(loads, 0);
    assert.equal(marks.has('data-start'), true);

    announceFirstText();
    assert.deepEqual(await Promise.all(asked), ['there', 'there']);
    assert.equal(await loadCounted(), 'there');
    assert.equal(loads, 1);
  });

  it('ends the start of the page, so the static frame is not drawn again', () => {
    assert.equal(marks.has('data-start'), false);
  });

  it('is null until it is there, and tells who draws it', async () => {
    const part = latePart(async () => Menu);
    let told = 0;
    const stop = part.subscribe(() => (told += 1));
    assert.equal(part.read(), null);
    part.start();
    await settled();
    assert.equal(part.read(), Menu);
    assert.equal(told, 1);
    stop();
  });

  it('that is gone shows the ribbon, is reported, and is asked for again the next time', async () => {
    const reported: string[] = [];
    setErrorReporter((cause) => reported.push(String(cause)));
    let isGone = true;
    const part = latePart(async () => {
      if (isGone) throw new TypeError('Failed to fetch dynamically imported module');
      return Menu;
    });
    assert.equal(isPartMissing(), false);
    part.start();
    await settled();
    assert.equal(part.read(), null);
    assert.equal(isPartMissing(), true);
    assert.equal(reported.length, 1);

    isGone = false;
    part.start();
    await settled();
    assert.equal(part.read(), Menu);
    setErrorReporter(null);
  });
});

describe('the services of the page before their code is there', () => {
  it('find the language of a text at once, and say that no word list is coming', () => {
    const services = latePageServices(() => new Promise<PageServices>(() => undefined));
    assert.equal(services.detect('Wo ist der Bahnhof?').lang, 'de');
    assert.equal(services.isLexiconComing(), false);
    assert.doesNotThrow(() => services.speech.cancel());
  });

  it('answer without a word list when their code is gone, because the readers of it know no failure', async () => {
    const reported: string[] = [];
    setErrorReporter((cause) => reported.push(String(cause)));
    const services = latePageServices(async () => {
      throw new TypeError('gone');
    });
    assert.equal(await services.lexicon(), null);
    assert.equal(reported.length, 1);
    await assert.rejects(services.translator.status('en', 'de'), /gone/);
    setErrorReporter(null);
  });
});
