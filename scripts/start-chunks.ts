/**
 * Packs the scripts of the first screen into four files.
 *
 * WITHOUT IT THE DOCUMENT NAMES A HUNDRED FILES. The bundler cuts the code
 * wherever two routes share a module, and an icon of 200 bytes becomes a file. On
 * a phone each one is a request, and nothing is on the screen before the last.
 *
 * THE LISTS ARE COMPUTED FROM THE IMPORTS, so nobody keeps them by hand. What a
 * start file imports is in the start. What it loads with `import()` is not, and
 * comes after the first text (`app/lib/shell/late-part.ts`).
 *
 * THE ENTRY STAYS ALONE. It waits at its top level for the texts and for the files
 * of the screen. Everything in the same file would wait with it, and a file of the
 * screen that needs that file would never run: a page that hangs without an error.
 *
 * LIBRARIES APART FROM OUR CODE. They rarely change, so a deploy leaves their
 * files in the cache of every device. `page` is what the entry and the root need.
 * `app` is the frame, the store and the screen at "/". A page of the server loads
 * both, because its frame shows the account and keeps the device in sync.
 */
import { relative, sep } from 'node:path';

import type { Plugin } from 'vite';

const ENTRY = 'app/entry.client.tsx';
/** The files that every page starts with. */
const EVERY_PAGE = [ENTRY, 'app/root.tsx'];
/** The files that the app document names: the frame and the screen at "/". */
const APP_START = ['app/routes/_app.tsx', 'app/routes/translate.tsx'];

/** Everything a set of modules imports, directly or through others. `import()` is not followed. */
export function importedBy({
  starts,
  importsOf,
}: {
  starts: readonly string[];
  importsOf: (id: string) => readonly string[];
}): Set<string> {
  const found = new Set(starts);
  // A set hands out what is added while it is read, so this ends when nothing new comes.
  for (const id of found) {
    for (const imported of importsOf(id)) found.add(imported);
  }
  return found;
}

/** The path of a module in this repository. The router adds a query to the modules of a route. */
function pathOf({ id, root }: { id: string; root: string }): string {
  const [file = ''] = id.split('?');
  return relative(root, file).split(sep).join('/');
}

function isLibrary(id: string): boolean {
  return id.includes('/node_modules/');
}

interface StartChunks {
  plugin: Plugin;
  /** For `output.codeSplitting` of the browser build. */
  groups: { name: string; test: (id: string) => boolean; priority: number }[];
  rest: { name: string; minShareCount: number; entriesAware: true };
}

export function startChunks(root: string): StartChunks {
  let everyPage = new Set<string>();
  let appStart = new Set<string>();

  return {
    plugin: {
      name: 'kenning-start-chunks',
      applyToEnvironment: (environment) => environment.name === 'client',
      // All modules are known here, and no file is cut yet.
      renderStart() {
        const ids = [...this.getModuleIds()];
        const from = (paths: readonly string[]): Set<string> => {
          const starts = ids.filter((id) => paths.includes(pathOf({ id, root })));
          if (starts.length < paths.length) throw new Error(`Not in the build: one of ${paths.join(', ')}.`);
          return importedBy({ starts, importsOf: (id) => this.getModuleInfo(id)?.importedIds ?? [] });
        };
        everyPage = from(EVERY_PAGE);
        for (const entry of ids.filter((id) => pathOf({ id, root }) === ENTRY)) everyPage.delete(entry);
        appStart = from(APP_START);
      },
      // Such a file runs before the one it needs, and the screen breaks with "x is not a function".
      generateBundle(_options, bundle) {
        const importsOf = (name: string): readonly string[] => {
          const file = bundle[name];
          return file?.type === 'chunk' ? file.imports : [];
        };
        const inCircle = Object.keys(bundle).filter((name) => importedBy({ starts: importsOf(name), importsOf }).has(name));
        if (inCircle.length > 0) throw new Error(`These files import each other in a circle: ${inCircle.join(', ')}.`);
      },
    },
    groups: [
      { name: 'page-libraries', priority: 4, test: (id) => everyPage.has(id) && isLibrary(id) },
      { name: 'page', priority: 3, test: (id) => everyPage.has(id) },
      { name: 'app-libraries', priority: 2, test: (id) => appStart.has(id) && isLibrary(id) },
      { name: 'app', priority: 1, test: (id) => appStart.has(id) },
    ],
    // One file for each set of screens that share something. No `entriesAwareMergeThreshold`: it puts modules of
    // different sets into one file, and then two files can import each other.
    rest: { name: 'shared', minShareCount: 2, entriesAware: true },
  };
}
