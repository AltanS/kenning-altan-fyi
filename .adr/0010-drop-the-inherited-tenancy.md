# 0010: No tenancy, no organizations, no CMS

- **Status:** Accepted
- **Date:** 2026-09-04, shortened 2026-12-27
- **Deciders:** operator

## Context

This repository was cloned from `ts-factory-stack`, a starter for business apps. It
brought organizations, memberships, roles, a query wrapper that filtered by tenant
(`tenantDb`), a small CMS on files and a REST surface over all of it. Nothing of that
was written for this product. An audit looked for a caller in the app, the CLI, the
tests and the production database, and found neither a caller nor a row.

It was not free to carry. It was the largest source of "which of these do I use", and
`tenantDb` put a rule about tenants in front of every new table, in an app that has
none.

## Decision

- Everything that existed only for the tenancy is gone: the tables, the screens, the
  endpoints, the wrapper and the CMS.
- **A table needs no tenant.** A row of a person names the account in a `user_id` that
  points at `users` and cascades. Every query goes through `getRawDb()`.
- API keys stand alone. A key is ordinary or a superadmin key, and belongs to the
  installation.
- The database commands of the CLI (`admin/db/*`) and the runner of the data
  migrations ([ADR-0002](0002-data-migrations.md)) stay.

## Alternatives Considered

- **Keep it, in case the product grows a feature for teams.** The cost is paid every
  day and the benefit is a guess. A tenancy that a real need asks for would be built
  around `users` and would not look like that one.
- **Keep the tables and drop only the screens.** The migrations, the types and the rule
  survive, and the next audit is harder because the proof of disuse is gone.

## Consequences

- `getRawDb()` has no counterpart left. The name has outlived its reason.
- This repository and `ts-factory-stack` are far apart. A fix there has to be carried
  over by hand.

## References

- `app/lib/route-classification.ts`, the list of what is left under `app/routes/`.
- [ADR-0011](0011-plain-accounts-replace-the-encrypted-layer.md), the accounts.
