/**
 * Writes one document: a server page for a request, or the app document for the
 * build.
 *
 * THE WHOLE PAGE IS READY BEFORE THE FIRST BYTE (`onAllReady`). No route streams
 * anything, and a page that fails half way can still answer with a real status.
 *
 * A SERVER PAGE gets a fresh nonce and its policy. THE APP DOCUMENT gets neither:
 * it is a file, and Express sends it with the hashes of its scripts. Vite serves
 * inline scripts of its own while developing, so the header is for production.
 */
import { randomBytes } from 'node:crypto';
import { PassThrough } from 'node:stream';

import { createReadableStreamFromReadable } from '@react-router/node';
import { renderToPipeableStream } from 'react-dom/server';
import { ServerRouter, type EntryContext } from 'react-router';

import { DEFAULT_LANGUAGE, resolveDocumentLanguage } from '#app/i18n/language-prefs';
import { isAnalyticsHost } from '#app/lib/analytics-host';
import { reportError } from '#app/lib/report-error';
import { isBuildRequest } from '#app/lib/shell/build-request';
import { isAppPath } from '#app/lib/shell/contract';
import { DocumentInfoProvider, type DocumentInfo } from '#app/lib/shell/document-info';
import { documentPolicy, EXTRA_FORM_ACTION_HEADER, POLICY_HEADER } from '#app/lib/shell/policy';

/** How long a page may take before it is cut off. */
const RENDER_TIMEOUT_MS = 6_000;

const NONCE_BYTES = 16;

/** The head script picks the language in the browser, so the file says the default. */
const APP_DOCUMENT = {
  world: 'app',
  language: DEFAULT_LANGUAGE,
  isAnalyticsEnabled: false,
} satisfies DocumentInfo;

function describeDocument(request: Request): DocumentInfo {
  // In production Express answers every app path itself. While developing they come here.
  if (isBuildRequest() || isAppPath(new URL(request.url).pathname)) return APP_DOCUMENT;
  return {
    world: 'server',
    language: resolveDocumentLanguage(request.headers),
    // Behind Traefik the browser's host arrives in `X-Forwarded-Host`; direct, it is `Host`.
    isAnalyticsEnabled: isAnalyticsHost(request.headers.get('x-forwarded-host') ?? request.headers.get('host')),
    // Without a policy header a nonce has no use, and React warns about it while developing.
    nonce: import.meta.env.PROD ? randomBytes(NONCE_BYTES).toString('base64') : undefined,
  };
}

function setDocumentHeaders(headers: Headers, { nonce, isAnalyticsEnabled }: DocumentInfo): void {
  headers.set('Content-Type', 'text/html; charset=utf-8');
  const extraOrigin = headers.get(EXTRA_FORM_ACTION_HEADER);
  headers.delete(EXTRA_FORM_ACTION_HEADER);
  if (nonce === undefined) return;
  const extraFormActions = extraOrigin !== null && extraOrigin.trim() !== '' ? [extraOrigin.trim()] : undefined;
  headers.set(POLICY_HEADER, documentPolicy({ nonce, isAnalyticsEnabled, extraFormActions }));
}

export default function handleRequest(
  request: Request,
  status: number,
  headers: Headers,
  routerContext: EntryContext,
): Promise<Response> | Response {
  const info = describeDocument(request);
  setDocumentHeaders(headers, info);
  if (request.method === 'HEAD') return new Response(null, { status, headers });

  return new Promise((resolve, reject) => {
    let finalStatus = status;
    const { pipe, abort } = renderToPipeableStream(
      <DocumentInfoProvider value={info}>
        <ServerRouter context={routerContext} url={request.url} nonce={info.nonce} />
      </DocumentInfoProvider>,
      {
        nonce: info.nonce,
        onAllReady() {
          clearTimeout(timer);
          const body = new PassThrough();
          resolve(new Response(createReadableStreamFromReadable(body), { headers, status: finalStatus }));
          pipe(body);
        },
        onShellError(error) {
          clearTimeout(timer);
          reject(error);
        },
        onError(error) {
          finalStatus = 500;
          reportError(error, { source: 'document-render' });
        },
      },
    );
    const timer = setTimeout(abort, RENDER_TIMEOUT_MS);
  });
}
