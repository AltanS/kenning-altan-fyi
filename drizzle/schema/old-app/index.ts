/**
 * The tables of the app that ran here before Kenning kept its data on the device.
 *
 * KEPT FOR THE WAY BACK, DROP IN THE RELEASE AFTER. If the new version has to be taken back, the old one finds
 * its data as it left it. So nothing here is dropped or changed yet, and nothing here is filled any more.
 *
 * They stand in the schema although hardly anything reads them, because `drizzle:generate` writes a
 * `DROP TABLE` for every table it does not find here. What still touches them is said at each table:
 *   - the carry-over, which gives an account its old searches, questions and rooms (`app/models/sync-rows.server.ts`)
 *   - the start of the server, which closes the runs that waited (`app/models/old-jobs.server.ts`)
 *   - the deletion of an account (`app/services/auth.server.ts`)
 *
 * `sync_blobs` is not here. An open tab of the old app still writes it, see `../sync.ts`.
 */
export * from './dictionary';
export * from './runs';
export * from './readers';
