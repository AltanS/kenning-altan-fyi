# kenning.altan.fyi

## Commands & Quality Gate

```bash
pnpm dev                # The server (server.ts) with Vite; needs a Postgres (docker compose up)
pnpm lint               # oxlint + anti-slop (--max-warnings 0); pnpm lint:fix for auto-fixes
pnpm typecheck          # react-router typegen && tsc (never run tsc without --noEmit)
pnpm test:unit          # Unit tests (tests/unit/**/*.test.ts)
pnpm test:integration   # Needs PG_URL (it makes its own databases) and DB_* of a migrated one; see README, Tests
pnpm build              # Production build + static document, file list and sw.js (scripts/after-build.ts)
pnpm cli                # Management CLI (use --prod with TRANSLATE_PROD_URL + TRANSLATE_API_KEY)
pnpm drizzle:generate   # Generate schema migration (drizzle/migrations/)
pnpm drizzle:migrate    # Apply schema migrations
```

- **No cloud CI.** `.githooks/pre-push` is the only test gate (`lint -> typecheck -> test:unit -> build`, run inside the `ts-dev` toolbox if not already in a container). Install hooks once per clone via `pnpm install` (`prepare`) or `make hooks` in the workspace root. Bypass only deliberately: `SKIP_TESTS=1 git push`.
- **Registry pin:** `.npmrc` pins `@sprqvntrs` to `https://registry.npmjs.org/` so installs need no GitHub token.
- **Production container (`scripts/start.sh`, `bay.toml`):** Runs the schema migrations, `cli data-migration run`, then `server.ts` as the one process, with a 384 MB old-space cap in a 768 MB container. Change the cap and `bay.toml` `memory` together.

## Linting & UI Guardrails

- **oxlint only (`.oxlintrc.json`):** Runs with vendored `tools/oxlint/anti-slop/` (never edit that directory). Fix findings in code; never downgrade rules or add suppressions. Unavoidable type assertions require a `// SAFETY:` comment immediately above the assertion/statement.
- **`overrides` globs in `.oxlintrc.json`:** Every pattern MUST start with `**/`, otherwise oxlint silently matches nothing.
- **Design rules (`DESIGN.md`):** Read `DESIGN.md` before UI changes. `tests/unit/design-rules.test.ts` fails the build on thick left borders (`border-l-4`, `border-l-[3px]`, `border-left: 3px/4px`) or em dashes anywhere in copy, comments, or CLI output (use commas).

## Architecture & Invariants

- **Local-first (`ADR-0015`):** The device owns the data and does the translating. A screen under `app/routes/_app.tsx` is part of one static document: no `loader`, no `action`, no request for what it shows (enforced by unit tests). The server serves files, accounts, row sync, shared courses, the legal pages and `/super`.
- **No model on the server:** No server code may call a language model, hold a key for one, or load a job queue (`tests/unit/no-text-reaches-a-provider.test.ts`). The one part that talks to a provider is the course maker on the device, with the learner's own account (`docs/own-courses.md`). A learner may use any model, and a test result only informs (`docs/ai-models.md`).
- **Never log what somebody typed:** no search text, no note, no synced payload, no link with a query string, and never an account beside any of them.
- **The store (`app/lib/store/`):** Dexie is imported only there. Every other module uses the ports in `ports.ts`. The newest edit of a row wins, by lamport and then by device id. The app never deletes data of the reader by itself.
- **Sync (`app/lib/sync/`):** `wire.ts` is the contract. Every `/api/v2/` route that needs an account runs its checks in `app/middleware/sync/serve.ts`, in a fixed order. A `401` or `412` pauses sync and deletes nothing on the device.
- **Offline (`ADR-0014`, `docs/offline.md`):** The service worker keeps the document and the files of one build, never an answer or a server page.
- **Auth & routes (`ADR-0011`):**
  - Every file under `app/routes/` MUST be classified in `app/lib/route-classification.ts` (enforced by unit test).
  - `app/services/auth.server.ts` must never show whether an address is on file. A link is spent in one atomic `UPDATE ... RETURNING`. `users.password_changed_at` is the session epoch.
  - Only the exact word `SIGN_UP=open` opens sign-up. Otherwise `pnpm cli invite <address>` prints a link.
  - Production requires `APP_URL`, `SESSION_SECRET`, `PIGEON_API_KEY`, and `PIGEON_BASE_URL` (development prints mails to the console). `/super/*` is double-fenced (`bay.toml` `locked = ["/super"]` + `users.is_superadmin`).
  - `server.ts` strips incoming `x-client-ip` and writes it from `req.ip` (via `TRUST_PROXY`); `app/middleware/rate-limit.ts` trusts only `x-client-ip`.
- **A row of a person** names the account in a `user_id` that points at `users` and cascades. `tests/integration/account-deletion.test.ts` fails for a column that it does not know, so add a new one there.
- **CLI (`ADR-0001`):** What works on a running installation is an endpoint under `app/routes/api.v1.*` first (`requireSuperadminApiKey`, `parseJsonBody`, `jsonError` from `#app/lib/api-auth.server`), then a handler in `cli/lib/direct-transport-handlers.ts`, then a command that uses `transport`. The ADR lists the commands that open the database directly. Hide credential columns with `Omit<Select*, ...>` + explicit Drizzle projections (see `app/models/api-keys.server.ts`).
- **Data migrations (`ADR-0002`):** Put backfills and bulk fix-ups in `drizzle/data-migrations/migrations/<YYYY-MM-DD>-<slug>.ts` (tracked in `data_migrations`, auto-run on deploy).
- **The device dictionary (`ADR-0013`):** `app/lib/local-dictionary/` must NEVER be imported by `.server` modules, models, API routes, or the CLI (enforced by unit test). Its hits are shown and go nowhere else.
- **What is left of the old app:** The tables in `drizzle/schema/old-app/` stay for one release, as the way back. Only the carry-over of old words, the deletion of an account and `app/models/old-jobs.server.ts` may touch them. `app/lib/ended-routes.ts` holds the answers for tabs that still run the old build.

## Reference Docs

- Design system: [DESIGN.md](DESIGN.md)
- ADRs: [.adr/README.md](.adr/README.md)
- Offline architecture: [docs/offline.md](docs/offline.md)
- Own and shared courses: [docs/own-courses.md](docs/own-courses.md)
- What our tests say about each model: [docs/ai-models.md](docs/ai-models.md)
- Course content: [content/SPEC.md](content/SPEC.md), [content/STYLE.md](content/STYLE.md)
- Language/framework/CLI rules: `.claude/cli.md`, `.claude/typescript-rules.md`, `.claude/react-rules.md`, `.claude/react-router-rules.md`
