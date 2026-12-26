import '@fontsource-variable/inter';
import '@fontsource-variable/victor-mono';
import { useEffect, useSyncExternalStore } from 'react';
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration } from 'react-router';
import type { Route } from './+types/root';
import { sessionRenewalMiddleware } from '#app/middleware/session-renewal';
import stylesheet from './app.css?url';
import { late } from '#app/components/late';
import { LoadingProvider } from '#app/context/loading';
import { reportError } from '#app/lib/report-error';
import { I18nProvider } from '#app/i18n/I18nProvider';
import { APP_NAME } from '#app/lib/app-name';
import { registerServiceWorker } from '#app/lib/service-worker';
import { documentAttributes, useDocumentInfo } from '#app/lib/shell/document-info';
import { HEAD_SCRIPT } from '#app/lib/shell/head-script';
import { afterFirstText, announceFirstText } from '#app/lib/shell/late-part';
import { Matomo, MatomoRouteTracker } from '#app/components/site/matomo';

/**
 * The root of both worlds, and it has NO LOADER.
 *
 * A loader here would put server data into every document, and the app document
 * is one static file that a build writes with no request and no database. What a
 * document has to know about itself comes from `document-info.ts`, who is signed
 * in comes from `GET /api/me` after the first paint, and a toast from a server
 * action comes from `_doc.tsx`.
 */

// The two variable body faces are self-hosted through fontsource, so the app
// makes no request to a third-party font host. Bricolage Grotesque, the display
// face, is declared as an `@font-face` in `app.css` over a file in
// `public/fonts`.
export const links: Route.LinksFunction = () => [
  { rel: 'stylesheet', href: stylesheet },
  // The two PWA links. The manifest is what makes the app installable, and the
  // apple-touch-icon is the only icon iOS reads, it ignores the manifest's own
  // icon list entirely.
  { rel: 'manifest', href: '/manifest.webmanifest' },
  { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' },
];

// Nothing has been said yet when the first text appears. `late-toast.ts` keeps what is said before it is here.
const Toaster = late(async () => (await import('#app/components/ui/toaster')).Toaster);

/** The title of every screen that has none of its own. A tab without a title shows the address. */
export const meta: Route.MetaFunction = () => [{ title: APP_NAME }];

/**
 * THE SESSION COOKIE SLIDES FROM HERE, not from `authMiddleware`. The root is an
 * ancestor of every route, so this one middleware renews a server page, a
 * `.data` fetch and an `/api/` resource route, gated or not. It reads no
 * database. See `app/middleware/session-renewal.ts`.
 */
export const middleware = [sessionRenewalMiddleware];

const neverChanges = (): (() => void) => () => undefined;

/** False on the server and in the render that hydrates its markup, true from then on. */
function useIsHydrated(): boolean {
  return useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const info = useDocumentInfo();
  const isHydrated = useIsHydrated();
  // THE APP DOCUMENT IS THE SAME FILE FOR EVERY SCREEN, so its first title can
  // only be the product's name. React does not remove a title that was in the
  // markup and that no component rendered, so the first render has to be this
  // very element. The screen's own title takes its place right after.
  const isNeutralHead = info.world === 'app' && !isHydrated;

  return (
    <html lang={info.language} {...documentAttributes(info)} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {/* First, so the theme and the language are settled before the styles
            arrive. A browser hides the nonce from scripts, hence the warning. */}
        <script nonce={info.nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: HEAD_SCRIPT }} />
        {isNeutralHead ? <title>{APP_NAME}</title> : <Meta />}
        <Links />
        {/* Server pages of the production host only. See `#app/lib/analytics-host`:
            stage and a laptop would otherwise be counted as real use. The app
            document never loads the tracker, because its screens hold typed text. */}
        {info.isAnalyticsEnabled && <Matomo nonce={info.nonce} />}
      </head>
      <body className="font-sans">
        <I18nProvider language={info.language}>{children}</I18nProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  const { isAnalyticsEnabled, world } = useDocumentInfo();

  // Register the service worker, production only. The rules and the reasons are
  // in `#app/lib/service-worker`: the registration OBJECT is what the update
  // ribbon's reload path needs, and one module owns it. After the first text,
  // because a first install asks for every file of the app at once.
  useEffect(() => {
    void afterFirstText().then(registerServiceWorker);
  }, []);
  // A page from a server has its text before any script. The app's layout says
  // it for the app.
  useEffect(() => {
    if (world === 'server') announceFirstText();
  }, [world]);

  return (
    <LoadingProvider>
      {/* Every screen change after the first document is a router transition,
          which the head snippet cannot see. This renders nothing. */}
      {isAnalyticsEnabled && <MatomoRouteTracker />}
      <Outlet />
      {/* `system`, not a hardcoded `light`. The app has a class-based dark
          mode, so a fixed light value gave a dark-mode user a white toast on a
          dark page. */}
      <Toaster closeButton position="bottom-right" theme="system" />
    </LoadingProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = 'Oops!';
  let details = 'An unexpected error occurred.';
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    if (error.status === 404) {
      message = '404';
      details = 'The requested page could not be found.';
    } else {
      message = 'Error';
      details = error.statusText || details;
      reportError(error, { boundary: 'root', status: error.status });
    }
  } else {
    reportError(error, { boundary: 'root' });
    if (import.meta.env.DEV && error && error instanceof Error) {
      details = error.message;
      stack = error.stack;
    }
  }

  return (
    <main className="pt-16 p-4 container mx-auto">
      <h1>{message}</h1>
      <p>{details}</p>
      {stack && (
        <pre className="w-full p-4 overflow-x-auto">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
}
