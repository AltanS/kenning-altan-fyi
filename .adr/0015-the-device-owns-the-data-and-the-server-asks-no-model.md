# 0015: The device owns the data, and the server asks no model

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** operator

## Context

Until December 2026 Kenning was a server app. A search was a request. The answer
came from a shared dictionary in Postgres, and where that had none, a job in a queue
asked a language model at a provider. Translations, explanations, study notes, topic
rooms and quiz cards were made this way, with a second process, spending caps, votes
and a store of generated rows around them. The device held lists and notes in
TinyBase and sent them to the server as one JSON document.

Four things were wrong with that:

- Every word that somebody typed reached our server, and many reached a provider.
- Each new word cost money, so the app needed an account in front of it.
- Without a network there was no answer.
- One document for everything had a limit of 2 MB, and two devices that wrote at the
  same time had to merge all of it.

## Decision

1. **The device owns the data.** Words, notes, lists, pages and answers live in
   IndexedDB, through Dexie (`app/lib/store`). Every screen reads from there.
2. **The device translates.** The translator of the browser answers first where there
   is one, then an engine from our packs (`app/lib/ai/engine-table.ts`). A language
   model is the learner's choice, and the app says what our tests found about it
   (`docs/ai-models.md`).
3. **The server asks no language model,** holds no key for one and has no job queue.
   `tests/unit/no-text-reaches-a-provider.test.ts` fails when a provider or a queue
   comes back. A learner can bring an account of their own at a provider, and then
   their device talks to it directly (`docs/own-courses.md`).
4. **An account only adds a copy.** It syncs single rows
   (`app/lib/sync/wire.ts`), and the newest edit wins. The app works without one.
5. **The old app is gone from the code, and not from the database.** Its tables stay
   for one release in `drizzle/schema/old-app/`, so that the version before can be
   deployed again.

## What the old app still gets

| What | Answer |
|---|---|
| The data on a device | The new store copies `translate-primary` at each start (`app/lib/store/migrate-legacy.ts`) |
| The document of an account | `POST /api/v2/sync/carry-over` turns the rows of the server into new ones, once. The device merges the old blob from `/api/v1/sync/blob` whenever that has grown |
| An open tab | Its screens go to the new ones (`APP_REDIRECTS`). Its calls end in an answer it can show (`app/lib/ended-routes.ts`) |
| Jobs that waited in the queue | Deleted at each start of the server (`app/models/old-jobs.server.ts`) |

## Alternatives Considered

- **Keep the server jobs as a better second answer.** That keeps the provider, the
  caps, the worker and the sentence on the privacy page, for a feature that most
  readers would leave off.
- **Drop the old tables in the same release.** One migration less to remember, and no
  way back. Rejected.
- **Leave the old code in place and unreachable.** Every later change would have to
  ask which of the two apps a file belongs to. Rejected.

## Consequences

- The first translation needs a download on a browser without a translator of its own.
- The server is small: one process, and nothing to pay per word.
- Quality depends on small engines. The app says where a pair is weak.
- The release after this one has to drop the tables in `drizzle/schema/old-app/`, the
  schemas of the old queue, the blob route, the carry-over and the list of ended
  routes, as soon as no reader needs them.
- Deleting an account has to reach the old tables until then.
  `tests/integration/account-deletion.test.ts` fails for a column that it does not know.
