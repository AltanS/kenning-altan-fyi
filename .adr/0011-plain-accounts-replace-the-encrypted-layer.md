# 0011: Plain accounts, and a copy that the server can read

- **Status:** Accepted
- **Date:** 2026-09-04, rewritten 2026-12-27
- **Deciders:** operator

## Context

The first account layer of this app was copied from `openplate-sync`. It had a random
sign-in name in place of an address, a passphrase that went through Argon2id in the
browser, a key that the server never held, and a recovery code as the only way back
in. That bar protects a food diary, which is health data. This app holds vocabulary,
and the bar was never chosen for it. It came with the clone.

The one real reader paid for it: no address, no name they had chosen, and no way to
reset a forgotten passphrase. The operator said on 2026-09-04: "a plain user
signup/super admin flow, I want to be able to reset my password."

An invite system with a table and a bootstrap token came the day before, and went with
the encrypted layer. Sign-up was open after that. It is closed by default now, see
below.

## Decision

**An account is an address and a password.** `users` holds the address (stored trimmed
and in lower case, unique), a bcrypt hash, when the address was confirmed, when the
password changed and whether it is a superadmin. No name, no roles.

**There is no account before the link.** Asking for one writes a row in
`signup_requests`: the address and the digest of a link that lives for one day. The
account is made by whoever opens the link and chooses a password there. An address
that is never confirmed is forgotten a week after its link has ended.

**`SIGN_UP` decides who may ask.** Only the exact word `open` opens the form. With
anything else the page says that sign-up is closed, and `pnpm cli invite <address>`
prints a link. A misspelled value therefore closes and never opens.

**A link is spent in one statement.** `UPDATE ... WHERE token_hash = ... AND used_at IS
NULL AND expires_at > now() RETURNING user_id`, never a read and then a write. Two
clicks on one link cannot both succeed.

**No answer says whether an address is on file.** Sign-in answers the same for an
unknown address, a wrong password and an unconfirmed row, and it always runs the hash
comparison. Asking for a link answers before it looks. This is decided in
`app/services/auth.server.ts` and not in a screen.

**A password change ends every other session.** The cookie holds `{ userId, issuedAt }`.
The auth middleware reads the user on every request and drops a cookie that is older
than `users.password_changed_at`. There is no table of sessions to sweep.

**The synced copy is readable.** `sync_rows` holds one plain JSON payload per row. Whoever runs the
database can read it. The privacy page says so.

**Mail goes through a small HTTP client** (`app/services/email.server.ts`), and to the
console in development. It is sent in the web process, after the answer to the reader.

**Superadmin is a flag** that `pnpm cli account grant-superadmin <address>` sets in the
database. On the hosted installation `/super` is also closed to everybody outside the
private network of the operator.

## Alternatives Considered

- **Keep the encrypted layer and add a reset.** A reset that brings the data back needs a
  key that the server can use. Then the server can read it, and the layer only looks as
  if it could not.
- **A sign-in link by mail and no password.** Every sign-in would depend on a mail that
  arrives, on a phone that may be offline a minute later.

## Consequences

- A dump of the database shows what readers with an account have saved, noted and looked
  up. This is the price of the decision. A reader who does not want it uses the app
  without an account, and then nothing leaves the device.
- Deleting an account deletes its rows in the same statement, because every table of a
  person points at `users` and cascades. `tests/integration/account-deletion.test.ts`
  fails for a column that it does not know.
- No log line may hold what somebody typed, and none may hold it beside an account.
- Sign-up and reset depend on a mail service. `invite` prints its link, so it does not.
- The limits per minute are in the memory of the process and end with a deploy. The
  limits on mails per day are in `abuse_counters`, under a peppered hash.

## References

- [ADR-0001](0001-cli-wraps-the-api.md), why the CLI opens the database for accounts.
- [ADR-0015](0015-the-device-owns-the-data-and-the-server-asks-no-model.md), what an
  account adds to an app that works without one.
- `drizzle/schema/users.ts`, `drizzle/schema/signup-requests.ts`,
  `drizzle/schema/sync-v2.ts`.
