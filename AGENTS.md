# kenning.altan.fyi

## Commands & Quality Gate

```bash
pnpm dev                # Web (server.ts) + pg-boss worker (worker.ts); needs docker compose up
pnpm lint               # oxlint + anti-slop (--max-warnings 0); pnpm lint:fix for auto-fixes
pnpm typecheck          # react-router typegen && tsc (never run tsc without --noEmit)
pnpm test:unit          # Unit tests (tests/unit/**/*.test.ts)
pnpm test:integration   # Self-skips unless TEST_API_KEY is set and server listens on :3456
pnpm build              # Production React Router build + precache manifest (scripts/build-precache.ts)
pnpm cli                # Management CLI (use --prod with TRANSLATE_PROD_URL + TRANSLATE_API_KEY)
pnpm drizzle:generate   # Generate schema migration (drizzle/migrations/)
pnpm drizzle:migrate    # Apply schema migrations
```

- **No cloud CI.** `.githooks/pre-push` is the only test gate (`lint -> typecheck -> test:unit -> build`, run inside the `ts-dev` toolbox if not already in a container). Install hooks once per clone via `pnpm install` (`prepare`) or `make hooks` in the workspace root. Bypass only deliberately: `SKIP_TESTS=1 git push`.
- **Registry pin:** `.npmrc` pins `@sprqvntrs` to `https://registry.npmjs.org/` so installs need no GitHub token.
- **Production container (`scripts/start.sh`, `bay.toml`):** Runs `drizzle:migrate`, `cli data-migration run`, then both `worker.ts` (320 MB old-space cap) and `server.ts` (256 MB old-space cap) under `node --import tsx` inside a 768 MB container. Raise heap caps and `bay.toml` `memory` together.

## Linting & UI Guardrails

- **oxlint only (`.oxlintrc.json`):** Runs with vendored `tools/oxlint/anti-slop/` (never edit that directory). Fix findings in code; never downgrade rules or add suppressions. Unavoidable type assertions require a `// SAFETY:` comment immediately above the assertion/statement.
- **`overrides` globs in `.oxlintrc.json`:** Every pattern MUST start with `**/`, otherwise oxlint silently matches nothing.
- **Design rules (`DESIGN.md`):** Read `DESIGN.md` before UI changes. `tests/unit/design-rules.test.ts` fails the build on thick left borders (`border-l-4`, `border-l-[3px]`, `border-left: 3px/4px`) or em dashes anywhere in copy, comments, or CLI output (use commas).

## Architecture & Invariants

- **API-first (`ADR-0001`):** Non-bootstrap features land across four layers: `app/models/<resource>.server.ts` -> `app/routes/api.v1.<resource>.ts` (use `requireApiKey` / `requireSuperadminApiKey` / `parseJsonBody` / `jsonError` from `#app/lib/api-auth.server`, `paginatedJson` from `#app/lib/pagination.server`) -> `cli/lib/direct-transport-handlers.ts` (single file for all local CLI handlers) -> `cli/commands/<resource>.ts` (use `transport` + `isHttpTransport`). Hide credential columns with `Omit<Select*, ...>` + explicit Drizzle projections (see `app/models/api-keys.server.ts`). Bootstrap-only direct-DB exceptions: `api-key create`, `db check/migrate/reset`.
- **Data migrations (`ADR-0002`):** Put backfills and bulk fix-ups in `drizzle/data-migrations/migrations/<YYYY-MM-DD>-<slug>.ts` (tracked in `data_migrations`, auto-run on deploy).
- **Auth & routes (`ADR-0010`, `ADR-0011`):**
  - `/` and `/translate` share `app/routes/translate.tsx`. Because `/` sits outside `app/routes/_app.gated.tsx`, the account gate MUST live inside the shared loader keyed on the request (never path-keyed).
  - Every file under `app/routes/` MUST be classified in `app/lib/route-classification.ts` (enforced by unit test).
  - `app/services/auth.server.ts` must never expose email-enumeration differences; `user_tokens` must be consumed in one atomic `UPDATE ... RETURNING`; `users.password_changed_at` is the session epoch.
  - Production requires `SESSION_SECRET`, `PIGEON_API_KEY`, and `PIGEON_BASE_URL` (dev falls back to console mail). `/super/*` is double-fenced (`bay.toml` `locked = ["/super"]` + `users.is_superadmin`).
  - `server.ts` strips incoming `x-client-ip` and writes it from `req.ip` (via `TRUST_PROXY`); `app/middleware/rate-limit.ts` trusts only `x-client-ip`.
- **Sync & offline (`ADR-0014`):** Sync (`app/lib/sync/`) sends `X-Kenning-Expected-User` (`412` on mismatch), pauses via `app/lib/auth/signed-in-hint.ts` on `401`/`412`/account mismatch, and ONLY sign-out wipes the local store (enforced by unit test). Keep `search_history` out of the TinyBase sync blob (2 MiB cap). Service worker (`public/sw.js`) precaches build assets and `/offline` only, never answers or page HTML.
- **LLM & domain boundaries:**
  - Active default model is `google/gemini-3.8-flash` (`DEFAULT_ACTIVE_MODEL`, overridden by DB `llm.active` setting). Never pass `reasoningEffort` to `registry.complete` (OpenRouter rejects `none` for 3.8-flash).
  - Never use Zod `.max()` on room LLM schema arrays (causes Gemini 400 "too many states"); use `atMost` in `app/lib/rooms/llm-schema.ts`.
  - `phrase_translations`, `explanations`, and `quiz_scaffold_cards` are NOT dictionary data: never write them into `headwords`/`senses`/`translations`, and never truncate over-length phrase or room inputs (refuse instead).
  - `app/lib/local-dictionary/` must NEVER be imported by `.server` modules, models, workflows, API routes, or CLI (enforced by unit test). Never log or send device-dictionary hits, offline lookups, search queries, or `(user, topic)` pairs.
  - No route a reader can reach may load the provider client or the job queue. Only `/api/v1/translate` (superadmin key) and `/super/llm` do (enforced by `tests/unit/no-reader-reaches-a-provider.test.ts`).
  - The authorship of an explanation is private: no public read may ask which explanations one reader wrote.

## Reference Docs

- Design system: [DESIGN.md](DESIGN.md)
- ADRs: [.adr/README.md](.adr/README.md)
- Offline architecture: [docs/offline.md](docs/offline.md)
- Language/framework/CLI rules: `.claude/cli.md`, `.claude/typescript-rules.md`, `.claude/react-rules.md`, `.claude/react-router-rules.md`, `.claude/conform-to-react.md`, `.claude/workflows.md`
