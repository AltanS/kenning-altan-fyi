/**
 * Every file under `app/routes/` is classified in `app/lib/route-classification.ts`, and nothing is classified
 * that does not exist.
 *
 * It cannot check that a class is TRUE. It makes a route file that nobody asked the question about impossible to
 * ship. The files come from the file system and not from `app/routes.ts`, so a file that is not registered is
 * noticed too, and the two are compared.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RouteConfigEntry } from '@react-router/dev/routes';

import {
  CLASSIFIED_ROUTE_FILES,
  ROUTE_CLASSIFICATION,
  type RouteAccess,
} from '../../app/lib/route-classification';
import routes from '../../app/routes';

/** Resolved from this module's own location, so the working directory is irrelevant. */
const ROUTES_DIR = resolve(import.meta.dirname, '../../app/routes');

/**
 * Every route file on disk, as a path relative to `app/routes/`.
 *
 * `encoding: 'utf8'` is not decoration. Without it `recursive: true` types the
 * result as `(string | Buffer)[]`, which does not typecheck against a string
 * array and sends the next reader looking for a cast.
 */
function listRouteFiles(): string[] {
  return readdirSync(ROUTES_DIR, { recursive: true, encoding: 'utf8' })
    .filter((entry) => entry.endsWith('.ts') || entry.endsWith('.tsx'))
    .map((entry) => entry.split('\\').join('/'))
    .toSorted();
}

const REMEDY =
  'Add it to ROUTE_CLASSIFICATION in app/lib/route-classification.ts with the mechanism that guards it: ' +
  "'public', 'gated-layout', 'gated-inline', 'ended', 'bearer-token' or 'module'. " +
  'A route nobody classified is a route nobody decided about.';

/** Whether `app/routes.ts` registers a file of each class. A new class does not compile until somebody says so. */
const IS_REGISTERED = {
  public: true,
  'gated-layout': true,
  'gated-inline': true,
  ended: true,
  'bearer-token': true,
  module: false,
} satisfies Record<RouteAccess, boolean>;

/** Every route module the config registers, layouts included, relative to `app/routes/`. */
function registeredFiles(entries: readonly RouteConfigEntry[]): string[] {
  return entries.flatMap((entry) => [entry.file.replace(/^routes\//, ''), ...registeredFiles(entry.children ?? [])]);
}

type ClassifiedFile = { file: string; access: RouteAccess };

/** The files whose class and whose place in the routing tree contradict each other. */
function contradictions(classified: readonly ClassifiedFile[], registered: ReadonlySet<string>): string[] {
  return classified
    .filter(({ file, access }) => IS_REGISTERED[access] !== registered.has(file))
    .map(({ file, access }) => `${file} is '${access}' and ${registered.has(file) ? 'is' : 'is not'} registered`);
}

describe('route classification completeness', () => {
  it('finds route files to check, so the guard cannot pass on an empty list', () => {
    assert.ok(
      listRouteFiles().length > 20,
      `Only ${listRouteFiles().length} file(s) found under ${ROUTES_DIR}. The enumeration is broken, ` +
        'and a broken enumeration makes every assertion below vacuous.',
    );
  });

  it('classifies every file under app/routes/', () => {
    const classified = new Set(CLASSIFIED_ROUTE_FILES);
    const missing = listRouteFiles().filter((file) => !classified.has(file));

    assert.deepEqual(missing, [], `Unclassified route file(s): ${missing.join(', ')}. ${REMEDY}`);
  });

  it('classifies nothing that no longer exists', () => {
    const onDisk = new Set(listRouteFiles());
    const stale = CLASSIFIED_ROUTE_FILES.filter((file) => !onDisk.has(file));

    assert.deepEqual(
      stale,
      [],
      `Classified but absent from app/routes/: ${stale.join(', ')}. Remove the entry: a classification for ` +
        'a file that does not exist is a line of the public-surface audit that describes nothing.',
    );
  });

  it('agrees with app/routes.ts about which files are routed at all', () => {
    const classified = Object.entries(ROUTE_CLASSIFICATION).map(([file, { access }]) => ({ file, access }));

    assert.deepEqual(
      contradictions(classified, new Set(registeredFiles(routes))),
      [],
      'A file that leaves app/routes.ts has to leave the tree with it.',
    );
  });

  it('catches a file that nothing serves, and a helper that is served (guards the comparison)', () => {
    const classified = [
      { file: 'live.tsx', access: 'public' },
      { file: 'forgotten.tsx', access: 'gated-layout' },
      { file: 'helper.ts', access: 'module' },
    ] satisfies ClassifiedFile[];

    assert.deepEqual(contradictions(classified, new Set(['live.tsx', 'helper.ts'])), [
      "forgotten.tsx is 'gated-layout' and is not registered",
      "helper.ts is 'module' and is registered",
    ]);
  });

  it('gives every entry a reason a reader can act on', () => {
    // A SENTENCE, NOT A LENGTH CONTEST. Some reasons are one clause long and
    // that is right: `requireSuperadminApiKey.` names the exact function guarding the
    // route, which is all a reader needs to go and read it. What is banned is
    // an empty string or a placeholder, so the floor is low and the full stop
    // is what makes it a statement somebody wrote on purpose.
    const thin = Object.entries(ROUTE_CLASSIFICATION)
      .filter(([, classification]) => classification.reason.length < 10 || !classification.reason.endsWith('.'))
      .map(([file]) => file);

    assert.deepEqual(
      thin,
      [],
      `Entries with no usable reason: ${thin.join(', ')}. The category says WHAT, the reason says WHERE to ` +
        'look for the check, and the second one is what saves the next audit.',
    );
  });

  it('has translate.tsx public because it has no server half', () => {
    // The page translates on the device. `page/routes.test.ts` fails when a server half comes back.
    assert.equal(ROUTE_CLASSIFICATION['translate.tsx'].access, 'public');
  });
});
