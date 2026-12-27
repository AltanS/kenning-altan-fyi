# CLI Reference

`pnpm cli` manages an installation. `pnpm cli <command> --help` lists every option.

## Where a command runs

| Kind | Commands | Goes to |
|---|---|---|
| Through the API | `db ...`, `api-key list`, `api-key revoke` | This process without a flag. A server with `--remote=<url>`, or with `--prod`, which reads `TRANSLATE_PROD_URL`. The key is in `TRANSLATE_API_KEY` or `--token` |
| Directly to the database | `account ...`, `invite`, `api-key create`, `data-migration ...` | The database in `DB_*`, also with `--remote` |
| Files only | `content ...` | The working copy |

[ADR-0001](../.adr/0001-cli-wraps-the-api.md) says why, and which commands may open the
database directly.

## Accounts

```bash
pnpm cli invite <address> [--language en|de]    # print a sign-up link
pnpm cli account list [--format json]
pnpm cli account grant-superadmin <address>
pnpm cli account revoke-superadmin <address>
pnpm cli account rotate-epochs                  # after a restore, see docs/restore.md
```

A link of `invite` works once and for one day. It is a secret: whoever opens it first
chooses the password.

## API keys

```bash
pnpm cli api-key list
pnpm cli api-key create --name <name> [--superadmin]
pnpm cli api-key revoke <id>
```

Every endpoint under `/api/v1/` that the CLI calls needs a superadmin key.

## Database

```bash
pnpm cli db check          # is the connection there
pnpm cli db pool           # numbers of the connection pool
pnpm cli db tables         # list the tables
pnpm cli db describe <tbl> # columns of one table
pnpm cli db query <sql>    # run SQL, read only
```

## Data migrations

```bash
pnpm cli data-migration run   # apply what is new, a step of every deploy
pnpm cli data-migration list  # what is applied and what waits
```

A migration is a file `drizzle/data-migrations/migrations/<YYYY-MM-DD>-<slug>.ts` that
exports `default async function (db): Promise<void> { ... }`. See
[ADR-0002](../.adr/0002-data-migrations.md).

## Course content

```bash
pnpm cli content list
pnpm cli content check content [--blind] [--write] [--release]
pnpm cli content blind export content --out <folder>
pnpm cli content blind import <folder> --solver <family/model> [--write]
pnpm cli content sentences <lang> --from <folder> [--download]
pnpm cli content review <lang> --out <folder>
pnpm cli content build --out <packs folder>
```

`check --blind` calls a model at `BLIND_BASE_URL` and costs money. Nothing else here calls
one. [content/SPEC.md](../content/SPEC.md) describes the files and the checks.

## Structure

```
cli/
├── index.ts           # entry point, sets the log level and loads main.ts
├── main.ts            # registers the commands and chooses the transport
├── commands/          # one file per command group
└── lib/
    ├── transport.ts   # HTTP or in process
    ├── direct-transport-handlers.ts   # the endpoints, answered in process
    ├── schemas.ts     # what an answer has to look like
    ├── output.ts      # tables, JSON, messages
    ├── formatters/    # columns per resource
    └── importers/     # reads large export files as a stream
```

A field that is not in `cli/lib/schemas.ts` is dropped from the answer, so a new column
needs an edit there too.
