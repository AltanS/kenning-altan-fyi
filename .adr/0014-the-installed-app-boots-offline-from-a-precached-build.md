# 0014: The app is one static document that the service worker keeps

- **Status:** Accepted
- **Date:** 2026-10-09, rewritten 2026-12-27
- **Deciders:** operator (the goal), implementing agents (the design)

## Context

The installed app never got past its splash screen in airplane mode. A harness in a
real browser measured why: a navigation waited for a dead network without a limit, the
worker had no JavaScript of the build, and every page needed the server, because it was
written there for one reader.

The first answer kept the server pages and added a precached `/offline` screen beside
them. It worked, and it left two apps: one with a network and one without. Since the
data lives on the device ([ADR-0015](0015-the-device-owns-the-data-and-the-server-asks-no-model.md)),
no page of the app needs a server at all.

## Decision

1. **Every app path is the same static document,** for every address, language and
   reader (`APP_PATHS`). The build writes it once. No route under it may have a
   `loader` or an `action`.
2. **The worker keeps the document and the files of one build.** An app screen always
   comes from the cache, and the network is not asked. The install is all or nothing.
3. **The worker keeps no answer.** No server page, no route data, nothing under `/api/`.
   A cached answer would look live.
4. **A server page waits four seconds,** then the reader lands on `/offline?next=<path>`,
   which knows the way back.
5. **The signed-in hint draws the shell and may only hold sync back.** It is
   `{ userId, pause? }` in localStorage, and it is no credential. A 401 or another account
   pauses sync and never deletes anything on the device. Requests of the sync name the
   account they expect, and the server answers 412 when the cookie names another one.

[docs/offline.md](../docs/offline.md) describes how it works today, with the steps to
roll back.

## Alternatives Considered

- **Keep the HTML of pages that were visited.** Data that was written into the page, such
  as a message or an address, would be shown again as if it were new.
- **Stale while revalidate for the document.** The document of one build with the files of
  another paints and then cannot start.
- **Workbox.** The rules above are few, and the hard part is the change from one build to
  the next, which it does not decide for us.

## Consequences

- A start costs no request. A new build shows after the next load of the page.
- `public/sw.js` cannot be unit tested as a whole. Tests read its text and its rules.
- A bad worker can strand installed apps. `docs/sw-kill.js` is the way out.
- The installed app on iOS keeps storage of its own. What was imported in the browser is
  not there.

## References

- `docs/offline.md`, `app/lib/shell/contract.ts`, `scripts/after-build.ts`.
