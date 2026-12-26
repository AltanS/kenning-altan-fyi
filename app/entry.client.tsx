/**
 * The start of every page in the browser.
 *
 * TWO THINGS HAPPEN BEFORE THE FIRST RENDER. An address of the old kind, with the
 * typed text in the query, becomes one with the text in the fragment, before the
 * router reads it. And the copy of this page's language is loaded, so the first
 * text on the screen is in the right language.
 */
import { startTransition, StrictMode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { HydratedRouter } from 'react-router/dom';

import { loadLanguage } from '#app/i18n/load-language';
import { DocumentInfoProvider } from '#app/lib/shell/document-info';
import { addressWithFragment } from '#app/lib/shell/old-address';
import { readDocumentInfo } from '#app/lib/shell/read-document-info';

const info = readDocumentInfo(document.documentElement);

const rewritten = info.world === 'app' ? addressWithFragment(window.location) : null;
if (rewritten !== null) window.history.replaceState(null, '', rewritten);

await loadLanguage(info);

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <DocumentInfoProvider value={info}>
        <HydratedRouter />
      </DocumentInfoProvider>
    </StrictMode>,
  );
});
