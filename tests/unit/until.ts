/** Waiting in tests: for something that has to happen, and through a time in which nothing may. */
import assert from 'node:assert/strict';

/** Only a test that is about to fail waits this long. A busy machine can need seconds for what takes 5 ms. */
const LIMIT_MS = 20_000;
const LOOK_AGAIN_MS = 2;
const QUIET_MS = 50;

/** Goes on as soon as it has happened, however slow the machine is. `what` ends the sentence "waited for". */
export async function until(what: string, hasHappened: () => boolean | Promise<boolean>): Promise<void> {
  const end = performance.now() + LIMIT_MS;
  while (performance.now() < end) {
    if (await hasHappened()) return;
    await pause(LOOK_AGAIN_MS);
  }
  assert.fail(`waited ${LIMIT_MS / 1000} s for ${what}`);
}

/** A time in which nothing may happen. On a slow machine it can miss a fault, but never report one that is not there. */
export function quiet(ms = QUIET_MS): Promise<void> {
  return pause(ms);
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
