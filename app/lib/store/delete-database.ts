/**
 * Deletes databases that another tab may hold open.
 *
 * A delete request cannot be taken back. While another tab holds the database it stays in the queue of the
 * browser and runs whenever that tab closes, which can be a day after the reader gave up on Erase and went
 * on working. An UPGRADE can be taken back. It also has to wait until nobody else holds the database, so a
 * trial upgrade that is always rolled back shows that a delete would run now. A trial that comes too late
 * changes nothing.
 */
import { isKnownMissing } from './listed-databases';
import { StoreError } from './store-error';
import { withinTime } from './within-time';

/** A tab that will not let go blocks a delete without an end. After this long, Erase says so. */
const TIMEOUT_MS = 2000;

/** Throws `erase-blocked`, and leaves nothing in the queue, while another tab holds the database. */
export async function assertDeletable(name: string): Promise<void> {
  await withinTimeout({ name, work: tryUpgrade(name) });
}

/** Call it right after {@link assertDeletable}. A database that is missing counts as deleted. */
export async function deleteDatabase(name: string): Promise<void> {
  await withinTimeout({ name, work: runDelete(name) });
}

async function tryUpgrade(name: string): Promise<void> {
  const version = await versionOf(name);
  if (version === null) return;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name, version + 1);
    let isAlone = false;
    request.addEventListener('upgradeneeded', () => {
      isAlone = true;
      request.transaction?.abort();
    });
    request.addEventListener('error', () => {
      if (isAlone) resolve();
      if (!isAlone) reject(failureOf({ name, request }));
    });
  });
}

export async function databaseExists(name: string): Promise<boolean> {
  return (await versionOf(name)) !== null;
}

/** null when there is no such database. */
async function versionOf(name: string): Promise<number | null> {
  return (await isKnownMissing(name)) ? null : openedVersion(name);
}

/** Asking must not create the database, so the upgrade that creates it is rolled back. */
function openedVersion(name: string): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    let isMissing = false;
    request.addEventListener('upgradeneeded', () => {
      isMissing = true;
      request.transaction?.abort();
    });
    request.addEventListener('error', () => {
      if (isMissing) resolve(null);
      if (!isMissing) reject(failureOf({ name, request }));
    });
    request.addEventListener('success', () => {
      const { version } = request.result;
      request.result.close();
      resolve(version);
    });
  });
}

function runDelete(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.addEventListener('success', () => resolve());
    request.addEventListener('error', () => reject(failureOf({ name, request })));
  });
}

function failureOf({ name, request }: { name: string; request: IDBOpenDBRequest }): Error {
  return new Error(`The browser could not delete the database "${name}".`, { cause: request.error });
}

function withinTimeout({ name, work }: { name: string; work: Promise<void> }): Promise<void> {
  const late = () => new StoreError({ kind: 'erase-blocked', message: `Another tab still holds the database "${name}".` });
  return withinTime({ ms: TIMEOUT_MS, work, late });
}
