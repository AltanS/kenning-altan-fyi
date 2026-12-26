/**
 * The static page: the frame that everybody sees before any script of the app runs.
 *
 * The head script fills its texts by their keys, outside of React and without a
 * typechecker. A key that somebody renames would leave an empty button and no error.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { z } from 'zod';

import { AppFrame } from '#app/components/app-frame';
import { TranslateFrame } from '#app/components/page/translate-frame';
import de from '#app/i18n/bundles/de.app';
import en from '#app/i18n/bundles/en.app';
import { TABS } from '#app/lib/shell/contract';

const html = renderToStaticMarkup(createElement(AppFrame));
const keys = [...html.matchAll(/data-copy="([^"]+)"/g)].map((match) => match[1] ?? '');

/** Finds a text the way the head script does. */
function textAt({ texts, key }: { texts: typeof en | typeof de; key: string }): string {
  const [namespace = '', ...path] = key.split('.');
  let found: unknown = new Map<string, unknown>(Object.entries(texts)).get(namespace);
  for (const name of path) found = z.record(z.string(), z.unknown()).parse(found)[name];
  return z.string().min(1).parse(found);
}

describe('the frame of the static page', () => {
  it('has a place for the title, the tabs and the box, and every one has a text in both languages', () => {
    assert.ok(keys.length >= 1 + TABS.length + 4, keys.join(' '));
    for (const key of keys) for (const texts of [en, de]) assert.doesNotThrow(() => textAt({ texts, key }), key);
  });

  it('has no word of its own except the name of the app, because it is one file for every language', () => {
    // The mark carries it too, as its title.
    assert.match(html.replaceAll(/<[^>]+>/g, ''), /^(?:Kenning)+$/);
  });

  it('has nothing to press or to type into, because nobody would answer yet', () => {
    assert.doesNotMatch(html, /<(?:a|button|input|textarea|select)\b|tabindex/i);
    assert.match(html, /^<div[^>]* aria-hidden="true"/);
  });

  it('shows the box only while a page starts, so it does not flash when somebody comes back to it', () => {
    const box = renderToStaticMarkup(createElement(TranslateFrame, { textOf: (key) => key }));
    assert.match(box, /^<div class="[^"]*\bhidden\b[^"]*in-data-start:flex/);
  });
});
