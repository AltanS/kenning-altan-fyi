/**
 * Delete, sync, undo: the Undo that the Notes tab offers brings the note back on every device, in whatever
 * order the sync and the two taps come. The delete can also be the second one, because the laptop was faster.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { deleteNote, writtenNotes, type WrittenNote } from '#app/components/notebook/written-notes';
import type { Undo } from '#app/components/notebook/saved-actions';
import type { NoteRow } from '#app/lib/store/ports';
import { NOW } from '../store/fixtures';
import { FakeServer } from './fake-server';
import { newPhone, type Phone } from './phone';

const KEPT: NoteRow = { id: 'kept:1:laptop:x', headwordId: null, text: 'Mine', keptFrom: { collection: 'listItems', id: 'i1', word: 'Haus' } };

const texts = async ({ store }: Phone): Promise<string[]> => (await writtenNotes(store)).map(({ text }) => text);

async function seenOn({ store }: Phone): Promise<WrittenNote> {
  const [note] = await writtenNotes(store);
  assert.ok(note !== undefined);
  return note;
}

/** A phone and a laptop that both show the note. The clock of the laptop can be wrong. */
async function twoDevices(skew = 0): Promise<{ phone: Phone; laptop: Phone; settle: () => Promise<void> }> {
  const server = new FakeServer();
  const phone = await newPhone(server);
  const laptop = await newPhone(server, undefined, { time: { now: NOW + skew } });
  await phone.store.rows.notes.put(KEPT);
  await phone.sync();
  await laptop.sync();
  const settle = async (): Promise<void> => {
    for (const device of [phone, laptop, phone, laptop]) await device.sync();
  };
  return { phone, laptop, settle };
}

describe('a kept note that is deleted and taken back', () => {
  for (const skew of [0, 5_000, -5_000]) {
    it(`comes back when the other device deleted it first, and its clock is ${skew} ms off`, async () => {
      const { phone, laptop, settle } = await twoDevices(skew);
      const seen = await seenOn(phone);
      await deleteNote({ store: laptop.store, note: await seenOn(laptop) });
      await laptop.sync();
      await phone.sync();
      // The list on the phone has not been drawn again yet, and the reader taps.
      const undo = await deleteNote({ store: phone.store, note: seen });
      await undo();
      await settle();
      assert.deepEqual([await texts(phone), await texts(laptop)], [['Mine'], ['Mine']]);
    });
  }

  /** Where the two taps fall between the steps of the syncs. */
  const orders = {
    'the sync comes between the two': async (phone: Phone, remove: () => Promise<Undo>) => {
      const undo = await remove();
      await phone.sync();
      await undo();
    },
    'both come before the sync': async (_phone: Phone, remove: () => Promise<Undo>) => {
      const undo = await remove();
      await undo();
    },
    'the delete is on its way when the undo comes': async (phone: Phone, remove: () => Promise<Undo>) => {
      const undo = await remove();
      await Promise.all([phone.sync(), undo()]);
    },
    'a sync is on its way when both come': async (phone: Phone, remove: () => Promise<Undo>) => {
      const syncing = phone.sync();
      const undo = await remove();
      await undo();
      await syncing;
    },
  };
  for (const [name, run] of Object.entries(orders)) {
    it(`comes back when ${name}`, async () => {
      const { phone, laptop, settle } = await twoDevices();
      const seen = await seenOn(phone);
      await run(phone, () => deleteNote({ store: phone.store, note: seen }));
      await settle();
      assert.deepEqual([await texts(phone), await texts(laptop)], [['Mine'], ['Mine']]);
    });
  }
});
