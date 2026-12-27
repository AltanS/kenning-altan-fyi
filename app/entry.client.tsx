/**
 * The start of every page in the browser.
 *
 * THREE THINGS HAPPEN BEFORE THE FIRST RENDER. An address of the old kind, with
 * the typed text in the query, becomes one with the text in the fragment, before
 * the router reads it. The copy of this page's language is loaded, so the first
 * text on the screen is in the right language. And in the app document the files of
 * the screen are loaded here, see `route-files.ts`.
 */
import { startTransition, StrictMode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { HydratedRouter } from 'react-router/dom';

import { loadLanguage } from '#app/i18n/load-language';
import { connectReturn } from '#app/lib/own-course/connect-return';
import { DocumentInfoProvider } from '#app/lib/shell/document-info';
import { addressWithFragment } from '#app/lib/shell/old-address';
import { forgetOldCookies } from '#app/lib/shell/old-cookies';
import { readDocumentInfo } from '#app/lib/shell/read-document-info';
import { loadRouteFiles } from '#app/lib/shell/route-files';
import { reportFailedStart } from '#app/lib/shell/start-rescue';

// A build has the file of the gate only when something that is not dropped names it. This can go when a screen starts one.
export { gateFile } from '#app/lib/ai/model/gate-file';

// The code of the sign-in at OpenRouter leaves the address before anything else reads it.
connectReturn.take({ address: window.location.href, replace: (path) => window.history.replaceState(window.history.state, '', path) });

const info = readDocumentInfo(document.documentElement);

const rewritten = info.world === 'app' ? addressWithFragment(window.location) : null;
if (rewritten !== null) window.history.replaceState(null, '', rewritten);
forgetOldCookies();

try {
  await Promise.all([loadLanguage(info), info.world === 'app' ? loadRouteFiles(window.location.pathname) : null]);
} catch (cause) {
  reportFailedStart();
  throw cause;
}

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
