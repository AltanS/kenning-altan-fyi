/**
 * Guard: an app screen does not use the copy of a server page.
 *
 * The app loads no legal text and no front door (`DOCUMENT_NAMESPACES`). A
 * component of an app screen that asks for one renders the bare key,
 * "links.title", and neither the typecheck nor a build sees it.
 */
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { describe, it } from 'node:test';

import { DOCUMENT_NAMESPACES } from '#app/i18n/namespaces';
import { readAppFile, servedRoutes } from './route-tree';

const APP_LAYOUT = 'routes/_app.tsx';
const APP_ROUTES = new Set(servedRoutes().filter((route) => route.layouts.includes(APP_LAYOUT)).map((route) => route.file));
const USE = new RegExp(String.raw`useTranslation\(\[?[^)]*'(?:${DOCUMENT_NAMESPACES.join('|')})'|\bt\('(?:${DOCUMENT_NAMESPACES.join('|')}):`, 'u');

function sourceFiles(folder: string): string[] {
  return readdirSync(new URL(`../../../app/${folder}`, import.meta.url), { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.tsx'))
    .map((path) => `${folder}/${path}`);
}

describe('the copy of server pages', () => {
  it('is seen by the detector in every way to ask for it', () => {
    assert.match("const { t } = useTranslation('legal');", USE);
    assert.match("useTranslation(['settings', 'legal'])", USE);
    assert.match("t('legal:links.title')", USE);
    assert.doesNotMatch("useTranslation('settings'); t('links.title')", USE);
  });

  it('is used by no component and no app route', () => {
    const offenders = [...sourceFiles('components'), ...sourceFiles('routes').filter((file) => APP_ROUTES.has(file))].filter((file) => USE.test(readAppFile(file)));

    assert.deepEqual(offenders, [], 'Put the copy into a namespace that the app loads.');
  });
});
