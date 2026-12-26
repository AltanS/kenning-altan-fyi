# Restore the database from a backup

This page is for the whole app database. The dictionary alone has its own steps
in the README, under "Restore".

## The steps

1. Stop the app. The web process and the worker must not write while you restore.
2. Restore the backup into the database. Use `--single-transaction`, then compare
   row counts. `pg_restore` can report success when no row was loaded.
3. Give every account a new epoch. `DB_*` must point at the restored database:

   ```bash
   pnpm cli account rotate-epochs
   ```

4. Start the app. It runs the migrations that are newer than the backup.

Step 3 needs the table `sync_users`. If the backup is older than migration 0033,
do step 4 first and then step 3.

## Why step 3

The server numbers the changes of each account: 1, 2, 3. A device remembers the
last number it has read and asks for what came after it.

A restore turns the numbers back. New changes then get numbers that were used
before. A device that is ahead of the server notices this by itself. A device
that is behind does not, and it would skip changes without an error.

The epoch is the name of the numbering. When the name changes, a device forgets
its number, sends everything it has and reads everything once. No data is lost
by this. If two devices have the same row, the newer one wins, as always.

You can run the command again, and you can run it when the app is already up. It
costs one full sync for each device.

## What comes back, and what does not

| Data | After the restore |
|---|---|
| Lists, saved words, notes, pages, reviews | As old as the backup, until a device of the reader syncs. Then complete |
| The same data of a reader who has no device with a copy | As old as the backup |
| Changes a device has not sent yet | Safe on the device, sent at the next sync |
| Passwords | As old as the backup. A password that was changed later is the old one again |
| Sessions | A session that a later password change had ended works again |
| Accounts made after the backup | Gone. Their readers need a new link, their data is still on their devices |
| Sign-up and reset links used after the backup | Can be used again until they expire |
| Mail counters | As old as the backup |

To end all sessions, change `SESSION_SECRET` before step 4. Every reader then has
to sign in once.
