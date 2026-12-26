/**
 * Nobody loses a text that they wrote. Two devices can write the same note without having seen each other.
 * One text wins the place, and the other one stays as a note of its own, once, on every device.
 */
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { NoteRow } from '#app/lib/store/ports';
import { entry, listItem, NOW } from '../store/fixtures';
import { FakeServer } from './fake-server';
import { ME, newPhone, type Phone } from './phone';

let server: FakeServer;
let phone: Phone;
let laptop: Phone;

beforeEach(async () => {
  server = new FakeServer();
  phone = await newPhone(server);
  laptop = await newPhone(server);
});

function note(text: string, fields: Partial<NoteRow> = {}): NoteRow {
  return { id: 'n1', headwordId: null, text, ...fields };
}

/** Both devices sync until neither has anything new for the other. */
async function settle(): Promise<void> {
  for (const device of [phone, laptop, phone, laptop, phone]) await device.sync();
}

async function pass(seconds: number): Promise<void> {
  for (const { time } of [phone, laptop]) time.now += seconds * 1000;
  server.now = () => phone.time.now;
}

async function textsOn(device: Phone): Promise<string[]> {
  return (await device.store.rows.notes.list()).map((row) => row.text).toSorted();
}

async function assertBoth(texts: string[]): Promise<void> {
  for (const device of [phone, laptop]) {
    assert.deepEqual(await textsOn(device), texts.toSorted());
    assert.equal(await device.store.device.unsentCount(), 0);
  }
}

/** One note that both have, and then an edit on each without a network. */
async function writeApart(): Promise<void> {
  await phone.store.rows.notes.put(note('Both know this'));
  await settle();
  await pass(60);
  await phone.store.rows.notes.put(note('Written on the train'));
  await pass(60);
  await laptop.store.rows.notes.put(note('Written at home'));
  await settle();
}

describe('two texts for one note', () => {
  it('are both there: the newer one in its place, the other one as a note that says where it comes from', async () => {
    await writeApart();
    await assertBoth(['Written at home', 'Written on the train']);
    for (const device of [phone, laptop]) {
      const rows = await device.store.rows.notes.list();
      assert.equal(rows.find((row) => row.id === 'n1')?.text, 'Written at home');
      assert.deepEqual(rows.find((row) => row.id !== 'n1')?.keptFrom, { collection: 'notes', id: 'n1', word: null });
    }
    assert.equal(server.live(ME).length, 2, 'and the server has it once, though both devices made it');
  });

  it('stay so: more syncs make no more copies, and a deleted copy does not come back', async () => {
    await writeApart();
    await settle();
    const copy = (await laptop.store.rows.notes.list()).find((row) => row.keptFrom !== undefined);
    await laptop.store.rows.notes.remove(copy?.id ?? '');
    await settle();
    await assertBoth(['Written at home']);
  });

  it('make no copy when the second one was written over the first', async () => {
    await phone.store.rows.notes.put(note('First'));
    await settle();
    await pass(60);
    await laptop.store.rows.notes.put(note('Second'));
    await settle();
    await pass(60);
    await phone.store.rows.notes.put(note('Third'));
    await phone.store.rows.notes.put(note('Third, a word more'));
    await settle();
    await assertBoth(['Third, a word more']);
  });

  /** The first one on the phone, then the second one on the laptop. Neither had seen the other. */
  async function writeBoth(first: string, second: string): Promise<void> {
    await phone.store.rows.notes.put(note(first));
    await pass(60);
    await laptop.store.rows.notes.put(note(second));
    await settle();
  }

  const HOLDS = { 'starts with it': ['Milk', 'Milk\nBread'], 'ends with it': ['Bread\nEggs', 'Milk\nBread\nEggs'], 'is the same but for spaces around it': [' Milk\n', 'Milk'] } as const;
  for (const [how, [first, second]] of Object.entries(HOLDS)) {
    it(`make no copy when the newer text ${how}, in whole lines`, async () => {
      await writeBoth(first, second);
      await assertBoth([second]);
    });
  }

  const HIDES = { 'inside a word': ['no', 'I do not know'], 'inside a line': ['Milk', 'Milk and bread'], 'at the end of a line': ['bread', 'Milk and bread'], 'between other lines': ['Bread', 'Milk\nBread\nEggs'] } as const;
  for (const [where, [first, second]] of Object.entries(HIDES)) {
    it(`are both there when the first one only happens to stand ${where} of the newer one`, async () => {
      await writeBoth(first, second);
      await assertBoth([first, second]);
    });
  }
});

describe('a text written without a network', () => {
  /** The phone writes on the train. The laptop then does its own work on the same note, and sends each step. */
  async function onTheTrain(onLaptop: (() => Promise<void>)[]): Promise<void> {
    await phone.store.rows.notes.put(note('Both know this'));
    await settle();
    await pass(3600);
    await phone.store.rows.notes.put(note('An hour of work on the train'));
    for (const step of onLaptop) {
      await pass(3600);
      await step();
      await laptop.sync();
    }
    await settle();
  }

  async function save(text: string): Promise<void> {
    await laptop.store.rows.notes.put(note(text));
  }

  it('is kept however often the other device has saved the same note since', async () => {
    await onTheTrain(['One', 'Two', 'Three'].map((text) => () => save(text)));
    await assertBoth(['An hour of work on the train', 'Three']);
  });

  it('also when the other device has deleted the note after a save', async () => {
    await onTheTrain([() => save('One'), () => laptop.store.rows.notes.remove('n1')]);
    await assertBoth(['An hour of work on the train']);
  });

  it('also when the edit from elsewhere came from an older build, which does not say what it had seen', async () => {
    await onTheTrain([]);
    server.write(ME, [{ c: 'notes', id: 'n1', l: Math.floor(phone.time.now / 1000) + 60, d: 'old-build', u: NOW, del: false, p: { headwordId: null, text: 'From an older build' } }]);
    await settle();
    await assertBoth(['An hour of work on the train', 'From an older build']);
  });

  it('is kept too when the clock of the device was years behind, whichever of the two wins', async () => {
    await phone.store.rows.notes.put(note('Both know this'));
    await settle();
    await pass(2 * 86_400);
    await phone.store.rows.notes.put(note('Phone, first'));
    await phone.sync();
    await phone.store.rows.notes.put(note('Phone, second'));
    await phone.sync();
    const now = laptop.time.now + 60_000;
    laptop.time.now = Date.UTC(2020, 0, 1);
    await laptop.store.rows.notes.put(note('With a flat battery'));
    laptop.time.now = now;
    phone.time.now = now;
    server.now = () => now;
    await settle();
    await assertBoth(['Phone, second', 'With a flat battery']);
  });
});

describe('a field that stands open while a sync brings another text', () => {
  /** The phone opens the field, and then the laptop writes and the phone hears of it. */
  async function openField() {
    await phone.store.rows.notes.put(note('Both know this'));
    await settle();
    const over = await phone.store.rows.notes.get('n1');
    await pass(60);
    await laptop.store.rows.notes.put(note('Written on the laptop'));
    await laptop.sync();
    await phone.sync();
    await pass(60);
    return over;
  }

  it('saves its own text, and the other one is kept on both devices', async () => {
    const over = await openField();
    await phone.store.rows.notes.put(note('Typed on the phone'), { over });
    await settle();
    await assertBoth(['Typed on the phone', 'Written on the laptop']);
  });

  it('without the text of before, which stood in the field', async () => {
    const over = await openField();
    await phone.store.rows.notes.remove('n1', { over });
    await settle();
    await assertBoth(['Written on the laptop']);
  });
});

describe('two devices that take turns', () => {
  it('make no copy, however long the chain of edits gets', async () => {
    for (let turn = 0; turn < 40; turn += 1) {
      const device = turn % 2 === 0 ? phone : laptop;
      await device.store.rows.notes.put(note(`Turn ${turn}`));
      await pass(60);
      for (const each of [device, phone, laptop]) await each.sync();
    }
    await assertBoth(['Turn 39']);
  });
});

describe('the note of a saved word', () => {
  it('is kept the same way, with the word it was about', async () => {
    await phone.store.rows.listItems.put(listItem('i1', { note: 'As in the house of my aunt' }));
    await pass(60);
    await laptop.store.rows.listItems.put(listItem('i1', { note: 'Neuter' }));
    await settle();
    await assertBoth(['As in the house of my aunt']);
    const [kept] = await phone.store.rows.notes.list();
    assert.deepEqual(kept?.keptFrom, { collection: 'listItems', id: 'i1', word: 'Haus' });
    assert.equal((await phone.store.rows.listItems.get('i1'))?.note, 'Neuter');
  });
});

describe('a note that another device deleted', () => {
  it('stays when it was changed here without a network', async () => {
    await phone.store.rows.notes.put(note('Both know this'));
    await settle();
    await pass(60);
    await phone.store.rows.notes.put(note('Changed on the train'));
    await pass(60);
    await laptop.store.rows.notes.remove('n1');
    await settle();
    await assertBoth(['Changed on the train']);
  });

  it('is gone when nothing was changed', async () => {
    await phone.store.rows.notes.put(note('Both know this'));
    await settle();
    await pass(60);
    await laptop.store.rows.notes.remove('n1');
    await settle();
    await assertBoth([]);
  });
});

describe('a note that is too long for the server', () => {
  it('counts as only here, and stays as a text of its own when a short one from elsewhere takes its place', async () => {
    const long = 'Ein sehr langer Text. '.repeat(1000);
    await phone.store.rows.notes.put(note('Short'));
    await settle();
    await pass(60);
    await phone.store.rows.notes.put(note(long));
    await phone.sync();
    assert.equal(await phone.store.device.unsentCount(), 1);
    assert.deepEqual(await phone.store.device.refusedCount(), { tooLong: 1, unreadable: 0 });
    await pass(60);
    await laptop.store.rows.notes.put(note('Short, comma.'));
    for (const device of [laptop, phone, laptop]) await device.sync();
    assert.deepEqual(await textsOn(phone), [long, 'Short, comma.'].toSorted());
    assert.deepEqual(await textsOn(laptop), ['Short, comma.']);
    assert.equal(await phone.store.device.unsentCount(), 1, 'it is still only here, and still said so');
  });
});

describe('half an emoji', () => {
  it('is repaired when it is saved, so the note reaches the account', async () => {
    await phone.store.rows.notes.put(note('Cut here \ud83d'));
    await settle();
    assert.equal(await phone.store.device.unsentCount(), 0);
    await assertBoth(['Cut here \ufffd']);
  });

  it('also in a lookup, whose word somebody typed', async () => {
    await phone.store.rows.history.put({ ...entry('h1', NOW), query: 'a\ud83d' });
    await settle();
    assert.equal((await laptop.store.rows.history.get('h1'))?.query, 'a\ufffd');
  });
});
