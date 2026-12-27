# kenning.altan.fyi

An app to translate and to learn German, English, Spanish and Turkish. You type a
word or a sentence, and your device translates it. What you looked up fills a
notebook. The app asks you about it again later, beside a course of its own.

**It is local-first.** Your words, notes and answers live in a database in your
browser. The translation runs there too. The app opens and works without a
network and without an account.

**An account is optional.** It keeps the same notebook on your other devices. The
server then holds a copy, and whoever runs the server can read it. The privacy
page of the app says so as well.

**The server asks no language model.** Only one part of the app can use one from a
provider, the maker of own courses. It runs on your device, with an account of
your own at that provider. See [docs/own-courses.md](docs/own-courses.md).

This repository holds the whole app under the MIT licence. You can host it
yourself, see [Self-hosting](#self-hosting).

## Architecture in six lines

1. One process: Express runs React Router 8. There is no worker and no job queue.
2. Every screen of the app is one static document. A service worker keeps it on
   the device ([docs/offline.md](docs/offline.md)).
3. The data lives in IndexedDB, through Dexie (`app/lib/store`). Practice uses
   `ts-fsrs` (`app/lib/tutor`).
4. Engines, word lists and courses are files, called packs. The server offers them
   under `/packs/` from a folder that is not in this repository.
5. The server keeps accounts, the synced rows and the courses that learners share.
   Postgres is its only store. Drizzle manages the schema.
6. The legal pages, the account pages and the pages of the owner under `/super` are
   written by the server.

[ADR-0015](.adr/0015-the-device-owns-the-data-and-the-server-asks-no-model.md) says
why it looks like this.

## Self-hosting

### What you need

- Node.js 22.22 or newer. `.nvmrc` names version 24 for development, and the
  production image (`Dockerfile.pnpm`) runs on version 22.
- pnpm 11. The repository sets it in `packageManager`, so
  [corepack](https://nodejs.org/api/corepack.html) installs the right version.
- PostgreSQL 15 or newer with the extensions `pg_trgm` and `unaccent`, which most
  packages of Postgres bring along. Only the migrations of the old dictionary need
  them.

You need no token for a private registry. The two `@sprqvntrs/*` packages are on
npmjs.com under the MIT licence, and `.npmrc` sends this scope there. They publish
TypeScript that is not compiled, so Node loads them through tsx. The comment in
`vite.config.ts` says why they stay out of the server bundle.

### Install and run

```bash
git clone https://github.com/AltanS/kenning-altan-fyi.git
cd kenning-altan-fyi
pnpm install           # also sets the pre-push hook

# Bring up a Postgres. Skip this if you already have one.
docker compose up -d

cp .env.example .env   # at least the DB_* variables
pnpm drizzle:migrate   # create the schema
pnpm dev
```

The app runs at `http://localhost:3000`, or on the port in `PORT`. The dev server
listens on `127.0.0.1` only. To open it from another device, set `HOST`, for example
`HOST=$(tailscale ip -4) pnpm dev`.

### Packs

Without packs the app starts, but it has no word list, no course and no
translation engine of its own. Build them once, into a folder outside the
repository:

```bash
pnpm exec tsx scripts/packs/fetch.ts --into <sources>                 # download the pinned files
pnpm exec tsx scripts/packs/build.ts --out <packs> --from <sources>   # engines and models
pnpm cli content build --out <packs>                                  # word lists and courses
PACKS_DIR=<packs> pnpm dev
```

The language models are about 7 GB. The app offers a model on the device only where its
pack is in the manifest, so an installation without them still has every other model:
see [docs/ai-models.md](docs/ai-models.md).
`--only <pack id>` takes a single pack, and the ids are in `scripts/packs/pins.json`.
`scripts/packs/push.ts` copies a folder to a server, and `--without <id,id>` leaves
packs out. `GET /api/ready` says whether every file of the manifest is there.

### Accounts

`SIGN_UP` decides who may make an account. With `invite`, which is also the default,
sign-up is closed and you print a link:

```bash
pnpm cli invite <address>
```

The link works once and for one day. Whoever opens it chooses the password. With
`SIGN_UP=open` the page `/sign-up` mails such a link to anybody who asks.

A forgotten password is replaced through a mailed link on `/forgot-password`. Every
other device is signed out by that. Without `PIGEON_API_KEY` and `PIGEON_BASE_URL`,
development prints the mails to the console, and production refuses to send.

### The pages of the owner

`/super` holds the shared courses that wait for a yes, the reports about them, and
an echo of your network address to check `TRUST_PROXY`. Give yourself the right:

```bash
pnpm cli account grant-superadmin <address>
```

### Deployment

```bash
docker build -f Dockerfile.pnpm -t kenning-altan-fyi .
docker run --env-file .env -p 3000:3000 -v <packs>:/packs -e PACKS_DIR=/packs kenning-altan-fyi
```

The container runs `scripts/start.sh`:

1. It applies the schema migrations.
2. It runs the data migrations that are new
   ([ADR-0002](.adr/0002-data-migrations.md)).
3. It starts the server.

At its start the server deletes the jobs that an older version of Kenning left in
its queue. Those jobs would have sent texts of readers to a language model.

To run it without Docker, call `pnpm build`, `pnpm drizzle:migrate` and `pnpm start`.

To bring a backup back, follow [docs/restore.md](docs/restore.md). It has one step
that is easy to miss.

## Configuration

`.env.example` names every variable, with a comment and a placeholder. The code
reads them in `app/config/` and in `drizzle/db.ts`.

- `SESSION_SECRET` signs the session cookie. A new value signs everybody out.
- `PIGEON_API_KEY` and `PIGEON_BASE_URL` let mails leave the installation.
- `APP_URL` is the start of every link in a mail. Production does not start
  without it.
- `DB_POOL_MAX`, `DB_POOL_MIN`, `DB_IDLE_TIMEOUT_MS` and `DB_CONNECTION_TIMEOUT_MS`
  set the connection pool.

### Changes to the schema

`drizzle/schema.ts` is the one source. `pnpm drizzle:generate` writes a migration and
`pnpm drizzle:migrate` applies it. Never edit a migration by hand.

The tables in `drizzle/schema/old-app/` belong to the app that Kenning was before.
They stay for one release, as the way back. Nothing fills them any more.

## CLI

```bash
pnpm cli --help
pnpm cli api-key list
TRANSLATE_PROD_URL=https://app.example.com pnpm cli --prod db tables
```

Commands for keys and for the database can go to another server, with an API key in
`TRANSLATE_API_KEY`. Commands for accounts open the database directly, so run them
where `.env` is. See [`.claude/cli.md`](.claude/cli.md).

## Tests

```bash
pnpm lint                 # oxlint and the anti-slop rules
pnpm typecheck
pnpm test:unit
pnpm build
pnpm test:integration     # needs Postgres, see below
```

There is no CI in the cloud. `.githooks/pre-push` runs the first four before every
push. `pnpm install` sets the hook.

The integration tests in `sync/`, `signup/` and `shared-courses/` need `PG_URL`. They
make a database of their own and refuse to run without it. The others use the
`DB_*` variables and skip when `DB_HOST` is not set. Two of them call the CLI against
a running server and need `TEST_API_KEY`.

## Architecture decisions

The records are in [`.adr/`](.adr/README.md), with the rules for writing them. Read the
one about a part before you change that part.

| # | Title |
|---|-------|
| [0001](.adr/0001-cli-wraps-the-api.md) | CLI wraps the API |
| [0002](.adr/0002-data-migrations.md) | Data migrations alongside schema migrations |
| [0004](.adr/0004-custom-server-is-the-production-entry.md) | The custom `server.ts` is the production entrypoint |
| [0005](.adr/0005-oxlint-and-anti-slop-are-the-lint-gate.md) | oxlint plus anti-slop is the lint gate |
| [0007](.adr/0007-one-linter-and-typescript-7.md) | One linter (oxlint), and TypeScript 7 |
| [0010](.adr/0010-drop-the-inherited-tenancy.md) | No tenancy, no organizations, no CMS |
| [0011](.adr/0011-plain-accounts-replace-the-encrypted-layer.md) | Plain accounts, and a copy that the server can read |
| [0013](.adr/0013-the-device-dictionary-is-imported-by-the-reader-and-never-reaches-the-server.md) | The device dictionary is imported by the reader and never reaches the server |
| [0014](.adr/0014-the-installed-app-boots-offline-from-a-precached-build.md) | The app is one static document that the service worker keeps |
| [0015](.adr/0015-the-device-owns-the-data-and-the-server-asks-no-model.md) | The device owns the data, and the server asks no model |

## Contributing

Issues and pull requests are welcome.

1. Read [`AGENTS.md`](AGENTS.md). It holds the rules for people and for agents.
2. Run `pnpm install` after you clone. It sets the pre-push hook.
3. Write commit messages as
   [Conventional Commits](https://www.conventionalcommits.org).

## Licence

The code and the course content are under the MIT licence, see [`LICENSE`](LICENSE).
Sentences, engines, models and fonts have licences of their own. The page
`/attribution` names them, and the manifest names the licence of each pack.
