# 0013: The device dictionary is imported by the reader and never reaches the server

- **Status:** Accepted
- **Date:** 2026-10-07, shortened 2026-12-27
- **Deciders:** operator (the idea, the import from a file, no new dependency), implementing agent (the design)

**Not settled here:** the legal reading of the CC BY-SA terms. It is still the
operator's to get checked, for the display on the screen next to our own content.

## Context

The large bilingual dictionaries (WikDict, from Wiktionary) are under CC BY-SA.
Serving them would put a share-alike duty on this product, and the operator decided
against that. Our own word list is small, so it does not have every word.

`download.wikdict.com` sends no `access-control-allow-origin`, so a page of ours cannot
fetch a file from there. A file for one pair is SQLite, 20 to 26 MB.

## Decision

The reader downloads a WikDict file `xx-yy.sqlite3` and picks it in `/settings`. The
browser turns it into an index in a database of its own, `kenning-device-dictionary`.
Where our own word list does not have a word, the app looks there.

**The server never fetches, stores, passes on or hears about any of it.** The dictionary is
not in the store that syncs. `tests/unit/device-dictionary-never-reaches-server.test.ts`
fails when a server module imports `app/lib/local-dictionary/`.

A small reader for SQLite tables is part of the code
(`app/lib/local-dictionary/sqlite-table-reader.ts`). It scans one table.

## Alternatives Considered

- **One button that downloads through our server.** Easier for the reader, but the server
  then handles the share-alike data. The operator chose the clean line.
- **A SQLite package in WebAssembly.** It works, and it adds a dependency and about 25 MB
  of memory per open file, to read one table.
- **The dictionary in the app's own store.** That store syncs. Never.

## Consequences

- A reader who imports nothing sees no difference.
- The settings show the attribution to WikDict and the licence.
- Removing the browser data removes the dictionary, and the reader has to import it again.

## References

- [ADR-0015](0015-the-device-owns-the-data-and-the-server-asks-no-model.md)
- `tests/unit/local-dictionary-*.test.ts`
