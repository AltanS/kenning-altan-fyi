# The static app and its service worker

Every path in `APP_PATHS` (`app/lib/shell/contract.ts`) is one static document. The
same bytes go out for every address, language and reader. Everything a screen
shows comes from the device. All other pages are written by the server.

## The build

- `pnpm build` ends with `scripts/after-build.ts`. It moves the document to
  `build/shell.html`, writes its digest, script hashes and stamp to
  `build/shell.json`, the list of files to `build/client/precache.json`, and the
  same facts into `build/client/sw.js`.
- `precache.json` holds no file over 1 MB and nothing from `/packs`.
- The server does not start without these files, or when they do not fit together.
- The server and the worker decide with one rule, `appPathPattern()`, what an app
  path is.

## The worker

- An app screen always comes from the cache. The network is not asked.
- The install is all or nothing. A missing file, a redirect or a document of
  another build fails it, and the worker of before goes on.
- A newer worker takes over as soon as its install is complete. An open tab keeps
  running the build it was loaded with: `static-v4` holds the files of that build
  and of the one before. The next load of a page is the new build.
- A server page waits four seconds for the network, then the reader lands on
  `/offline?next=<path>`.
- Nothing under `/api/`, no route data and no server page is ever kept.
- A pack in `packs-v1` is answered from there. The worker never writes to it.

| Cache | Holds |
|-------|-------|
| `static-v4` | Files with a hash in the name. Old ones go when a worker activates. |
| `shell-<stamp>` | The document, one per build. |
| `sw-meta` | The install record: stamp, time, count, the last two lists. |
| `packs-v1` | Language packs. The app writes it, and only the reader deletes them. |

## From one build to the next

- A tab of the build before the static app asks for route data. The server answers
  with "load the document again", after 1.5 seconds. That build writes to IndexedDB
  after a tap, and a reload at once loses the write (`request-rules.server.ts`).
- A start whose scripts do not arrive loads the page again, once per build. When
  that did not help, the page says so in one sentence with a button, and nothing
  reloads by itself any more. `sessionStorage` keeps the list of builds, so a
  browser that blocks it gets the sentence at once (`start-rescue.ts`).
- A part that comes after the first text and does not arrive changes nothing on the
  page. The update ribbon asks for the reload (`late-part.ts`).
- The new store copies the old database `translate-primary` at each start, because a
  tab of the old build can still write to it. It takes out only what the reader has
  deleted here: rows that were copied before, and after an Erase what is older than
  that Erase (`app/lib/store/migrate-legacy.ts`).
- An old address goes to the screen that took over: `APP_REDIRECTS`.

## The policy

- The document has an enforced Content-Security-Policy with the hashes of its own
  inline scripts. A server page has one with a nonce.
- A worker takes its policy from its own file, so everything under `/assets` has
  one too. The engines need `script-src 'self' 'wasm-unsafe-eval'`, `worker-src
  'self' blob:` and `connect-src 'self'`. None of them needs `'unsafe-eval'`.
- Every answer has `Document-Isolation-Policy`, also one from the worker. The
  engines need it for more than one thread.

## Typed text

It lives in the address fragment, `/#q=Haus&from=de&to=tr`, which a browser never
sends. An old `/?q=Haus` link reaches the server once, on a device without the
worker. The server does not log it, and the document's `Referrer-Policy` keeps it out
of every later request.

## Accounts on one device

- Each account has its own database (`app/lib/store/databases.ts`). When another
  account signs in, the page opens that one, and the first stays closed on the
  device until its owner comes back.
- Signing out works without a network. The device is signed out at once. The
  mark `kenning-sign-out-owed` stays until the server has taken the cookie back,
  and nothing syncs before that.
- When an account is deleted, its words stay on the device, unless the reader
  deletes them in the same dialog. They are left over then
  (`app/lib/store/left-over.ts`): no account takes them over by itself. Each
  account that signs in is asked once. Settings can add, show and delete them.
- When the account was deleted on another device, `GET /api/me` says so with
  `goneUserId`, and the words are left over here too. The app says so in one row at
  the top. The mark `kenning-account-gone` keeps it there until the reader closes it,
  deletes the words, or signs in.
- A reader who signs out or deletes the account hears that it is done, and what became
  of the words here (`app/lib/shell/farewell.ts`). When the page ends with it, the
  message waits under `kenning.farewell` in `sessionStorage`, and the next app page of
  that tab says it once.
- An open tab hears that its session has ended (password changed, account deleted)
  from the sync that a visit starts: the reader comes back to the tab, or opens
  Settings, the account or the notebook. At most once a minute, never while the tab is
  hidden, and not at all without a session (`app/lib/sync/scheduler.ts`).
- What a guest writes who never had an account goes to the first account that
  signs in, without a question.
- Rows of the old build go to an account only when nobody else can have written
  them: it is the only account that this browser has seen, and nobody has signed out
  since. All others wait in the database `kenning-left-over`, and each account is
  asked once.
- "Add them" also brings back a word that the account has deleted. Lookups that find
  no place in a full history stay where they are, and the message says how many.
- While words of a signed-out account are on the device, Settings says so in one
  line, without a name, and can delete them. Before that it says how many changes no
  server has. What another tab has opened by then stays.

## Two texts that did not know of each other

- A note and a list item carry `seen`: the versions that their writer had on the
  screen (`app/lib/store/seen.ts`, `s` on the wire). A text that loses its place and
  is not among them is kept as a note of its own (`app/lib/store/kept-text.ts`),
  unless the winner is the same text with whole lines added before or after it.
- A field that stays open passes the row it was opened with, as `over`.
- A row without `seen` says nothing, so the other text is kept. Time decides only
  which of the two stands in the place.

## Roll back

Swap in the kill worker and deploy again:

```bash
cp docs/sw-kill.js build/client/sw.js
```

Each device installs it, empties every cache except `packs-*`, and reloads once. It
does not unregister itself: the app registers `/sw.js` on every load, so it would
come back and reload for ever. Ship the real worker to leave.

The build of before shows only what is still in `translate-primary`. After "Delete" on
left-over words that can be less than an account had there, and a file older than the
last Erase that is imported into that build goes again with the new one.

## Check it

- `tests/unit/shell/` and `tests/unit/service-worker-exclusions.test.ts` run the rules of
  the worker, the build and the document with a network and caches made for the test.
- Airplane mode in a real browser is a check by hand: install the app from a production
  build, close it, switch the network off, open it again and translate a word.
