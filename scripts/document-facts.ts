/**
 * Writes into the static app document what its head script must know about the
 * build it belongs to. Used by `after-build.ts`.
 *
 * The names of the built files exist only after the build, and the head script is
 * written before it. So the script carries a placeholder, and the facts take its
 * place before the hashes for the policy are taken.
 */
import { createHash } from 'node:crypto';

import type { LanguageCode } from '#app/i18n/language-prefs';
import { DOCUMENT_FACTS_PLACEHOLDER, type DocumentFacts } from '#app/lib/shell/head-script';

const VERSION_LENGTH = 12;

function textsOf(language: LanguageCode, files: readonly string[]): string {
  const found = files.filter((file) => file.startsWith(`/assets/${language}.app-`) && file.endsWith('.js'));
  const [file] = found;
  if (file === undefined || found.length > 1) {
    throw new Error(`Expected one file with the "${language}" texts of the app, found ${found.length}.`);
  }
  return file;
}

export function documentFacts(files: readonly string[]): DocumentFacts {
  const scripts = files.filter((file) => file.endsWith('.js')).toSorted();
  return {
    version: createHash('sha256').update(scripts.join('\n')).digest('hex').slice(0, VERSION_LENGTH),
    texts: { en: textsOf('en', files), de: textsOf('de', files) },
  };
}

/** @throws when the placeholder is not there exactly once. Else the first text would come late again, without a word. */
export function fillDocument({ html, files }: { html: string; files: readonly string[] }): string {
  const parts = html.split(DOCUMENT_FACTS_PLACEHOLDER);
  if (parts.length !== 2) {
    throw new Error(`The document must contain ${DOCUMENT_FACTS_PLACEHOLDER} exactly once, found ${parts.length - 1}.`);
  }
  return parts.join(JSON.stringify(documentFacts(files)));
}
