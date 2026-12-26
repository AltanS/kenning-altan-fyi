/**
 * Guard: every file under `app/routes/` is classified public or gated in
 * `app/lib/route-classification.ts`, and nothing is classified that does not
 * exist (M184 spec 03).
 *
 * WHAT THIS PROTECTS, AND WHAT IT DELIBERATELY DOES NOT
 *   It cannot check that a classification is TRUE. Nothing static can: the rule
 *   for `api.v1.translate.ts` is two lines of an action. What it CAN do is
 *   make an unclassified route file impossible to ship. The failure mode this
 *   milestone exists to prevent is not a wrong answer, it is a route nobody
 *   asked the question about, which is exactly how `/?q=` stayed open while
 *   `/translate` was being gated.
 *
 *   So the test is a forcing function with a loud remedy, not a proof. A new
 *   file fails it, and the only way to make it pass is to write down which of
 *   the mechanisms guards the file, which is a sentence somebody has to mean.
 *
 * BOTH DIRECTIONS ARE CHECKED. A missing entry is the important one, and a
 * STALE entry matters too: a classification for a deleted file is a line of the
 * manifest that describes nothing, and a reader auditing the public surface
 * would count it.
 *
 * THE ENUMERATION IS FROM THE FILE SYSTEM, not from `app/routes.ts`. A file
 * that exists but is not registered is precisely the kind of thing that should
 * be noticed rather than skipped. The last cases then compare the two: an
 * `unlinked` file that `app/routes.ts` still serves is a live screen the
 * manifest calls dead, and that is worse than no entry at all.
 *
 * NO ENVIRONMENT PRECONDITION. This is a unit test: it reads the repository and
 * imports one module with no server imports in it.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RouteConfigEntry } from '@react-router/dev/routes';

import {
  CLASSIFIED_ROUTE_FILES,
  PUBLIC_ROUTE_FILES,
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
 *
 * `+types` is excluded: React Router's typegen writes generated declaration
 * files beside the routes, and they are not routes.
 */
function listRouteFiles(): string[] {
  return readdirSync(ROUTES_DIR, { recursive: true, encoding: 'utf8' })
    .filter((entry) => entry.endsWith('.ts') || entry.endsWith('.tsx'))
    .filter((entry) => !entry.includes('+types'))
    .map((entry) => entry.split('\\').join('/'))
    .toSorted();
}

const REMEDY =
  'Add it to ROUTE_CLASSIFICATION in app/lib/route-classification.ts with the mechanism that guards it: ' +
  "'public', 'landing-loader-split', 'gated-layout', 'gated-inline', 'ended', 'bearer-token', 'module', " +
  "'unrouted', 'unlinked' or 'dev-only'. " +
  'A route nobody classified is a route nobody decided about, and the last one of those cost this product ' +
  'an open enrichment queue at /?q=.';

/**
 * Whether `app/routes.ts` registers a file of each class. `null` means it
 * depends on the environment. A record rather than a list, so a new class does
 * not compile until somebody answers the question for it.
 */
const IS_REGISTERED = {
  public: true,
  'landing-loader-split': true,
  'gated-layout': true,
  'gated-inline': true,
  ended: true,
  'bearer-token': true,
  module: false,
  unrouted: false,
  unlinked: false,
  'dev-only': null,
} satisfies Record<RouteAccess, boolean | null>;

/** Every route module the config registers, layouts included, relative to `app/routes/`. */
function registeredFiles(entries: readonly RouteConfigEntry[]): string[] {
  return entries.flatMap((entry) => [entry.file.replace(/^routes\//, ''), ...registeredFiles(entry.children ?? [])]);
}

type ClassifiedFile = { file: string; access: RouteAccess };

/** The files whose class and whose place in the routing tree contradict each other. */
function contradictions(classified: readonly ClassifiedFile[], registered: ReadonlySet<string>): string[] {
  return classified
    .filter(({ file, access }) => IS_REGISTERED[access] !== null && IS_REGISTERED[access] !== registered.has(file))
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
      'A file that leaves app/routes.ts and stays in the tree becomes \'unlinked\'. A file that comes back needs ' +
        'the class of the mechanism that guards it now.',
    );
  });

  it('catches an unlinked file that is still served, and a live one that is not (guards the comparison)', () => {
    // The case above is green when nothing is wrong. These four show that it
    // would notice.
    const classified = [
      { file: 'old-and-gone.tsx', access: 'unlinked' },
      { file: 'old-and-served.tsx', access: 'unlinked' },
      { file: 'live.tsx', access: 'public' },
      { file: 'forgotten.tsx', access: 'gated-layout' },
    ] satisfies ClassifiedFile[];

    assert.deepEqual(contradictions(classified, new Set(['old-and-served.tsx', 'live.tsx'])), [
      "old-and-served.tsx is 'unlinked' and is registered",
      "forgotten.tsx is 'gated-layout' and is not registered",
    ]);
  });

  it('keeps hand-written route types for unlinked files only', () => {
    // React Router writes the types of a served route. A file here for a served
    // one would shadow them, and its loader data would be whatever somebody typed
    // once.
    const byHand = readdirSync(resolve(ROUTES_DIR, '+types'), { encoding: 'utf8' }).map((file) => file.replace(/\.ts$/, '.tsx'));
    const unlinked = new Set(
      Object.entries(ROUTE_CLASSIFICATION).filter(([, { access }]) => access === 'unlinked').map(([file]) => file),
    );

    assert.deepEqual(byHand.filter((file) => !unlinked.has(file)), []);
  });

  it('gives every entry a reason a reader can act on', () => {
    // A SENTENCE, NOT A LENGTH CONTEST. Some reasons are one clause long and
    // that is right: `requireApiKey.` names the exact function guarding the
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

  it('calls every route that spent money ended', () => {
    // NAMED EXPLICITLY. A reader could start paid work at each of these. One that
    // comes back as anything else has to pass here first.
    // `no-reader-reaches-a-provider.test.ts` proves the answers.
    const spent = [
      'api.enrichment-request.$headwordId.ts',
      'api.enrichment-vote.ts',
      'api.explain.retry.ts',
      'api.explain.ts',
      'api.rooms.$id.retry.ts',
      'api.translation-phrase.retry.ts',
      'api.translation.$headwordId.reject.ts',
      'api.translation.$headwordId.retry.ts',
      'api.v1.transcribe.ts',
      'browse.explanations.tsx',
    ];
    const ended = Object.entries(ROUTE_CLASSIFICATION)
      .filter(([, { access }]) => access === 'ended')
      .map(([file]) => file);

    assert.deepEqual(ended.toSorted(), spent.toSorted());
  });

  it('has translate.tsx public because it has no server half', () => {
    // The page translates on the device, so there is no loader left for a rule to
    // stand in. What used to be the danger, an open `/?q=` that starts paid work,
    // needs a server half: `page/routes.test.ts` fails when one comes back.
    assert.equal(ROUTE_CLASSIFICATION['translate.tsx'].access, 'public');
  });

  it('calls no unlinked screen public', () => {
    // THE ROWS BEHIND THEM ARE FREE TEXT A PERSON TYPED, and their gate was a
    // layout that is not served any more. Whoever links one again has to choose a
    // live class first, and that choice is where the gate gets thought about.
    for (const file of ['rooms.tsx', 'rooms.$id.tsx']) {
      assert.ok(!PUBLIC_ROUTE_FILES.includes(file), file);
    }
  });
});
