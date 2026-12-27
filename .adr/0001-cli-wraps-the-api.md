# 0001: CLI wraps the API

- **Status:** Accepted
- **Date:** 2026-05-13, shortened 2026-12-27
- **Deciders:** Altan

## Context

The CLI (`pnpm cli ...`) used to import Drizzle models and talk to Postgres for
everything. Work on production then needs database credentials on the machine of the
operator, it passes no authentication, and the two code paths, CLI and web, drift apart
over time. An agent could not act on production at all without the raw database.

## Decision

**What works on a running installation is an HTTP endpoint first. The CLI command only
builds the request, sends it with an API key, and prints the answer.**

- Endpoints for the CLI live under `/api/v1/` and ask for a superadmin key.
- A command calls `transport` (`cli/lib/transport.ts`). Without a flag the transport
  answers in the same process, through `cli/lib/direct-transport-handlers.ts`. With
  `--remote=<url>` or `--prod` it sends the request over HTTP.
- The key is in `TRANSLATE_API_KEY` or `--token`.

**These commands open the database directly,** because each of them makes or repairs
something that the HTTP path depends on:

| Command | Why |
|---|---|
| `api-key create` | It makes the key that every request needs |
| `account ...` | The first superadmin cannot be made by a superadmin. `rotate-epochs` runs while the app is stopped |
| `invite` | A link that makes an account must not be something that a request can ask for |
| `data-migration ...` | It runs before the server is up |

**`content ...` uses neither.** It reads and writes files.

A new line in this table needs an edit here.

## Alternatives Considered

- **Keep the CLI on the database and add HTTP for the web only.** Two code paths for
  ever, and agents stay locked out of production.
- **GraphQL or an RPC layer in place of REST.** More tools to learn, and nothing gained at
  this size.
- **A service layer that the CLI imports.** The CLI still needs the database credentials.

## Consequences

- One path for authentication, whoever asks.
- An agent can get a key that can be taken away again, and never a database password.
- The table above has to stay short.
