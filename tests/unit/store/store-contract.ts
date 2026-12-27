/**
 * What every store promises, whatever it keeps the rows in.
 *
 * `dexie-store.test.ts` and `memory-store.test.ts` run this one suite. The other builders test their
 * screens on the in-memory store, so a promise that holds only there would be a bug on every device.
 */
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { HISTORY_KEEP, HISTORY_MAX_AGE_DAYS, type NoteRow, type Store } from '#app/lib/store/ports';
import { DAY_MS, NEVER, type FoldCard } from '#app/lib/tutor/types';
import type { Clock } from '#app/lib/store/clock';
import { contentName } from '#app/lib/own-course/copy';
import { ownCourseSchema } from '#app/lib/own-course/format';
import { aCourse, aCourseRow } from '../own-course/courses';
import { until } from '../until';
import { answer, confirmedClock, countingFold, document, entry, learnerItem, list, listItem, NOW, NOW_S, voidOf } from './fixtures';

export interface ContractDeps {
  fold: FoldCard;
  /** A clock that no server has confirmed. */
  now?: () => number;
  /** One that the server has confirmed. */
  clock?: Clock;
}

/** Opens an empty store. Each call is another device. */
export type OpenEmpty = (deps: ContractDeps) => Store;

/** A note of the reader, the same one each time. */
function note(text: string): NoteRow {
  return { id: 'n', headwordId: null, text };
}

/** The second version of a course, made from its first one. */
function next(goal: string) {
  return { ...aCourseRow(aCourse({ version: 2, goal })), before: [contentName(aCourse())] };
}

export function describeStoreContract(name: string, openEmpty: OpenEmpty): void {
  describe(name, () => {
    let store: Store;
    let clock = NOW;

    beforeEach(() => {
      clock = NOW;
      store = openEmpty({ fold: countingFold, now: () => clock });
    });

    describe('rows', () => {
      it('stamps a new row with lamport 1, this device and the time', async () => {
        const saved = await store.rows.lists.put(list('a'));
        const deviceId = await store.kv.get('deviceId');
        assert.deepEqual(saved, { ...list('a'), lamport: 1, deviceId, updatedAt: NOW, deleted: false });
        assert.deepEqual(await store.rows.lists.get('a'), saved);
      });

      it('counts the lamport up per row, whatever stamp the caller hands back', async () => {
        const first = await store.rows.lists.put(list('a'));
        clock = NOW + 5;
        const stale = { ...first, name: 'Renamed', lamport: 90, deviceId: 'other', deleted: true };
        const second = await store.rows.lists.put(stale);
        assert.deepEqual(second, { ...first, name: 'Renamed', lamport: 2, updatedAt: NOW + 5 });
        const other = await store.rows.lists.put(list('b'));
        assert.equal(other.lamport, 1);
      });

      it('clears the refusal of the server on the next edit', async () => {
        const refused = { ...list('a'), refused: 'too-large' };
        const saved = await store.rows.lists.put(refused);
        assert.equal('refused' in saved, false);
      });

      it('loses no write when many arrive at once', async () => {
        await Promise.all(Array.from({ length: 50 }, (_, n) => store.rows.lists.put(list('a', `name ${n}`))));
        assert.equal((await store.rows.lists.get('a'))?.lamport, 50);
      });

      it('answers null for an unknown id and lists by id', async () => {
        for (const id of ['b', 'a', 'Z', 'ä']) await store.rows.lists.put(list(id));
        assert.equal(await store.rows.lists.get('nope'), null);
        assert.deepEqual((await store.rows.lists.list()).map((row) => row.id), ['Z', 'a', 'b', 'ä']);
      });

      it('hides a removed row everywhere and goes on counting its lamport', async () => {
        await store.rows.listItems.put(listItem('i1'));
        await store.rows.listItems.remove('i1');
        assert.equal(await store.rows.listItems.get('i1'), null);
        assert.deepEqual(await store.rows.listItems.list(), []);
        assert.deepEqual(await store.rows.listItems.where('listId', 'l1'), []);
        // 1 was the write, 2 the tombstone. A device that saw the tombstone must accept the new row.
        assert.equal((await store.rows.listItems.put(listItem('i1'))).lamport, 3);
      });

      it('leaves nothing behind when the row to remove is unknown or already gone', async () => {
        await store.rows.notes.remove('nope');
        assert.equal(await store.device.unsentCount(), 0);
        await store.rows.lists.put(list('a'));
        await store.rows.lists.remove('a');
        await store.rows.lists.remove('a');
        assert.equal((await store.rows.lists.put(list('a'))).lamport, 3);
      });

      it('removes the items of a list with the list, and no others', async () => {
        await store.rows.lists.put(list('l1'));
        await store.rows.listItems.put(listItem('i1'));
        await store.rows.listItems.put(listItem('i2'));
        await store.rows.listItems.put(listItem('i3', { listId: 'l2' }));
        await store.rows.lists.remove('l1');
        assert.equal(await store.rows.lists.get('l1'), null);
        assert.deepEqual((await store.rows.listItems.list()).map((row) => row.id), ['i3']);
      });

      it('hands out copies', async () => {
        const mine = document('d', { body: { text: 'kept' } });
        const saved = await store.rows.documents.put(mine);
        mine.body = { text: 'changed by the caller' };
        saved.title = 'changed too';
        const read = await store.rows.documents.get('d');
        assert.deepEqual([read?.title, read?.body], ['d', { text: 'kept' }]);
      });

      it('keeps text of an imported dictionary on the row', async () => {
        await store.rows.listItems.put(listItem('i1', { local: { translationSnapshot: 'imported' } }));
        assert.deepEqual((await store.rows.listItems.get('i1'))?.local, { translationSnapshot: 'imported' });
      });

      it('holds a profile row per language and one for the person', async () => {
        await store.rows.profile.put({ id: 'me', kind: 'person', activeLang: 'tr', explainIn: 'de', lookupsIn: true });
        await store.rows.profile.put({ id: 'tr', kind: 'language', glossLang: 'de', size: 'normal', source: 'own', startUnit: null });
        assert.deepEqual((await store.rows.profile.list()).map((row) => row.kind), ['person', 'language']);
      });
    });

    describe('the stamp', () => {
      it('is the time in seconds once the server has confirmed the clock, and always more than before', async () => {
        const confirmed = openEmpty({ fold: countingFold, clock: confirmedClock(() => clock) });
        const lamports: number[] = [];
        for (const later of [0, 0, 60_000, -DAY_MS]) {
          clock += later;
          lamports.push((await confirmed.rows.lists.put(list('a'))).lamport);
        }
        assert.deepEqual(lamports, [NOW_S, NOW_S + 1, NOW_S + 60, NOW_S + 61]);
      });

      it('only counts while nobody has confirmed the clock', async () => {
        clock = NOW + 700 * DAY_MS;
        assert.equal((await store.rows.lists.put(list('a'))).lamport, 1);
      });
    });

    describe('text', () => {
      it('is repaired where half an emoji or a zero byte would keep it off the server', async () => {
        await store.rows.notes.put({ id: 'n1', headwordId: null, text: 'Merken \ud83d, \u0000und 😀' });
        assert.equal((await store.rows.notes.get('n1'))?.text, 'Merken \ufffd, und 😀');
      });

      it('is repaired in an id too, and the row is found by the old spelling', async () => {
        await store.rows.lists.put(list('f:\ud83d', 'Name'));
        assert.equal((await store.rows.lists.get('f:\ud83d'))?.id, 'f:\ufffd');
        await store.rows.lists.remove('f:\ud83d');
        assert.deepEqual(await store.rows.lists.list(), []);
      });
    });

    describe('a text in a field that was open while something else wrote it', () => {
      const texts = async () => (await store.rows.notes.list()).map((row) => row.text).toSorted();
      const kept = async () => (await store.rows.notes.list()).filter((row) => row.keptFrom !== undefined).map((row) => row.text);

      it('takes the place, and the one that was not on the screen is kept beside it', async () => {
        const over = await store.rows.notes.put(note('On the screen'));
        await store.rows.notes.put(note('From another tab'));
        const saved = await store.rows.notes.put(note('Typed'), { over });
        assert.equal((await store.rows.notes.get('n'))?.text, 'Typed');
        assert.deepEqual([await texts(), await kept()], [['From another tab', 'Typed'], ['From another tab']]);
        await store.rows.notes.put(note('Typed again'), { over: saved });
        assert.deepEqual(await kept(), ['From another tab'], 'once');
      });

      it('also when the field was empty, and when the reader deletes', async () => {
        await store.rows.notes.put(note('From another tab'));
        await store.rows.notes.put(note('Typed into an empty field'), { over: null });
        const over = await store.rows.notes.get('n');
        await store.rows.notes.put(note('Written meanwhile'));
        await store.rows.notes.remove('n', { over });
        assert.deepEqual(await texts(), ['From another tab', 'Written meanwhile']);
      });

      it('leaves no copy when the reader had it in front of them, and none of an empty one', async () => {
        const over = await store.rows.notes.put(note('One'));
        await store.rows.notes.put(note('Two'), { over });
        await store.rows.notes.put(note('Three'));
        await store.rows.notes.remove('n');
        const item = await store.rows.listItems.put(listItem('i'));
        await store.rows.listItems.put(listItem('i', { note: 'First' }), { over: item });
        assert.deepEqual(await texts(), []);
      });

      it('counts as seen when it is the same text, whoever wrote it again', async () => {
        const over = await store.rows.listItems.put(listItem('i', { note: 'As it was' }));
        await store.rows.listItems.put(listItem('i', { note: 'As it was', listId: 'l2' }));
        await store.rows.listItems.put(listItem('i', { note: 'Changed' }), { over });
        assert.deepEqual(await texts(), []);
      });
    });

    describe('an own course that two tabs write under one number', () => {
      const goals = async () => (await store.rows.documents.list()).map(({ body }) => ownCourseSchema.parse(body)).map(({ goal, from }) => [goal, from?.version]);

      it('is there twice, the first one as a copy', async () => {
        await store.rows.documents.put(aCourseRow(aCourse()));
        await store.rows.documents.put(next('Of the first tab'));
        await store.rows.documents.put(next('Of the second tab'));
        assert.deepEqual((await goals()).toSorted(), [['Of the first tab', 2], ['Of the second tab', undefined]]);
      });

      it('is there once when the second tab says the same', async () => {
        await store.rows.documents.put(aCourseRow(aCourse()));
        await store.rows.documents.put(next('Of both'));
        await store.rows.documents.put(next('Of both'));
        assert.deepEqual(await goals(), [['Of both', undefined]]);
      });
    });

    describe('where', () => {
      it('finds rows by an indexed field, by id order', async () => {
        await store.rows.items.put(learnerItem('i2', 'tr'));
        await store.rows.items.put(learnerItem('i1', 'tr'));
        await store.rows.items.put(learnerItem('i3', 'de'));
        assert.deepEqual((await store.rows.items.where('lang', 'tr')).map((row) => row.id), ['i1', 'i2']);
      });

      it('finds the rows without a value, but not the deleted ones', async () => {
        await store.rows.listItems.put(listItem('i1'));
        await store.rows.listItems.put(listItem('i2', { headwordId: 'h' }));
        await store.rows.listItems.put(listItem('i3'));
        await store.rows.listItems.remove('i3');
        assert.deepEqual((await store.rows.listItems.where('headwordId', null)).map((row) => row.id), ['i1']);
        assert.deepEqual((await store.rows.listItems.where('headwordId', 'h')).map((row) => row.id), ['i2']);
      });

      it('finds documents by kind, the first part of a compound index', async () => {
        await store.rows.documents.put(document('b', { at: 1 }));
        await store.rows.documents.put(document('a', { at: 2 }));
        await store.rows.documents.put(document('c', { kind: 'room' }));
        assert.deepEqual((await store.rows.documents.where('kind', 'explanation')).map((row) => row.id), ['a', 'b']);
      });

      it('refuses a field without an index instead of reading everything in silence', async () => {
        await assert.rejects(store.rows.lists.where('name', 'x'), { name: 'StoreError', kind: 'not-indexed' });
      });
    });

    describe('history', () => {
      it('lets go of entries that are too old', async () => {
        const confirmed = openEmpty({ fold: countingFold, clock: confirmedClock(() => clock) });
        await confirmed.rows.history.put(entry('old', NOW));
        clock = NOW + HISTORY_MAX_AGE_DAYS * DAY_MS + 1;
        await confirmed.rows.history.put(entry('new', clock));
        assert.deepEqual((await confirmed.rows.history.list()).map((row) => row.id), ['new']);
        // No tombstone: another device keeps its copy.
        assert.equal(await confirmed.device.unsentCount(), 1);
      });

      it('lets go of nothing because of a clock that may be wrong by years', async () => {
        await store.rows.history.put(entry('mine', NOW));
        clock = NOW + 2 * HISTORY_MAX_AGE_DAYS * DAY_MS;
        await store.rows.history.put(entry('future', clock));
        assert.deepEqual((await store.rows.history.list()).map((row) => row.id), ['future', 'mine']);
      });

      it('keeps the newest entries when there are too many', async () => {
        // One after the other: the fake IndexedDB needs minutes for thousands of open transactions.
        for (let n = 0; n < HISTORY_KEEP; n += 1) await store.rows.history.put(entry(`e${n}`, NOW - n));
        await store.rows.history.put(entry('newest', NOW + 1));
        const ids = new Set((await store.rows.history.list()).map((row) => row.id));
        assert.equal(ids.size, HISTORY_KEEP);
        assert.deepEqual([ids.has('newest'), ids.has('e0'), ids.has(`e${HISTORY_KEEP - 1}`)], [true, true, false]);
      });
    });

    describe('reviews and cards', () => {
      it('writes the event and the card together and answers the card', async () => {
        const returned = await store.reviews.append(answer('e1'));
        assert.equal(returned?.reps, 1);
        assert.deepEqual(await store.cards.get('c:house:de:r'), returned);
        assert.deepEqual(await store.reviews.forItem('c:house:de:r'), [answer('e1')]);
      });

      it('folds every event of the item in log order, and only those', async () => {
        const seen: string[][] = [];
        const spied = openEmpty({
          now: () => clock,
          fold: (itemKey, events) => {
            seen.push(events.map((event) => event.id));
            return countingFold(itemKey, events);
          },
        });
        await spied.reviews.append(answer('b', { at: NOW }));
        await spied.reviews.append(answer('x', { itemKey: 'c:other:de:r' }));
        await spied.reviews.append(answer('a', { at: NOW }));
        await spied.reviews.append(answer('late', { at: NOW - 1000 }));
        assert.deepEqual(seen, [['b'], ['x'], ['a', 'b'], ['late', 'a', 'b']]);
      });

      it('drops the card when a mark takes the only answer back', async () => {
        await store.reviews.append(answer('e1'));
        assert.equal(await store.reviews.append(voidOf('e1')), null);
        assert.equal(await store.cards.get('c:house:de:r'), null);
        assert.equal(await store.cards.countDue(NEVER), 0);
        assert.equal((await store.reviews.forItem('c:house:de:r')).length, 2);
      });

      it('refuses a second event with the same id and changes nothing', async () => {
        const first = await store.reviews.append(answer('e1'));
        await assert.rejects(store.reviews.append(answer('e1', { rating: 'again' })), { kind: 'duplicate-event' });
        assert.deepEqual(await store.reviews.forItem('c:house:de:r'), [answer('e1')]);
        assert.deepEqual(await store.cards.get('c:house:de:r'), first);
      });

      it('writes no event when the fold throws', async () => {
        const broken = openEmpty({
          now: () => clock,
          fold: () => {
            throw new Error('scheduler bug');
          },
        });
        await assert.rejects(broken.reviews.append(answer('e1')), /scheduler bug/);
        assert.deepEqual(await broken.reviews.recent(10), []);
        assert.equal(await broken.device.unsentCount(), 0);
      });

      it('reads the newest events first, and everything since a time in order', async () => {
        await store.reviews.append(answer('a', { at: 10 }));
        await store.reviews.append(answer('c', { at: 30 }));
        await store.reviews.append(answer('b2', { at: 20 }));
        await store.reviews.append(answer('b1', { at: 20 }));
        assert.deepEqual((await store.reviews.recent(3)).map((event) => event.id), ['c', 'b2', 'b1']);
        assert.deepEqual((await store.reviews.since(20)).map((event) => event.id), ['b1', 'b2', 'c']);
      });

      it('finds due and upcoming cards, the oldest day first', async () => {
        const dueOn = (itemKey: string, day: number) => store.reviews.append(answer(itemKey, { itemKey, day }));
        for (const [itemKey, day] of [['w:b', 5], ['w:a', 5], ['w:c', 3], ['w:d', 8], ['w:hidden', NEVER]] as const) {
          await dueOn(itemKey, day);
        }
        assert.deepEqual((await store.cards.due(5, 10)).map((card) => card.itemKey), ['w:c', 'w:a', 'w:b']);
        assert.deepEqual((await store.cards.due(5, 2)).map((card) => card.itemKey), ['w:c', 'w:a']);
        assert.equal(await store.cards.countDue(5), 3);
        assert.deepEqual((await store.cards.upcoming(5, 8)).map((card) => card.itemKey), ['w:a', 'w:b', 'w:d']);
        const many = await store.cards.getMany(['w:d', 'w:none', 'w:c']);
        assert.deepEqual(many.map((card) => card?.dueDay ?? null), [8, null, 3]);
      });
    });

    describe('values of this device', () => {
      it('has a device id before the first write, another one on each device', async () => {
        const id = await store.kv.get('deviceId');
        const other = await openEmpty({ fold: countingFold, now: () => clock }).kv.get('deviceId');
        assert.match(id ?? '', /^[0-9a-f-]{36}$/);
        assert.notEqual(id, other);
      });

      it('answers undefined for a value never set, and what was set after that', async () => {
        assert.equal(await store.kv.get('syncPause'), undefined);
        await store.kv.set('syncPause', { reason: 'expired', at: 7 });
        assert.deepEqual(await store.kv.get('syncPause'), { reason: 'expired', at: 7 });
        await store.kv.set('syncPause', null);
        assert.equal(await store.kv.get('syncPause'), null);
      });

      it('never counts as something to send', async () => {
        await store.kv.set('targetLanguage', 'tr');
        assert.equal(await store.device.unsentCount(), 0);
      });
    });

    describe('the device', () => {
      it('belongs to nobody, then to one account, and refuses a second', async () => {
        assert.equal(await store.device.owner(), null);
        await store.device.adopt(3);
        await store.device.adopt(3);
        await assert.rejects(store.device.adopt(4), { kind: 'other-owner' });
        assert.equal(await store.device.owner(), 3);
      });

      it('counts rows, tombstones and events that no server has', async () => {
        await store.rows.lists.put(list('a'));
        await store.rows.lists.put(list('b'));
        await store.rows.lists.remove('b');
        await store.reviews.append(answer('e1'));
        assert.equal(await store.device.unsentCount(), 3);
      });

      it('lets go of the account and keeps every row', async () => {
        await store.device.adopt(3);
        await store.rows.lists.put(list('a'));
        await store.reviews.append(answer('e1'));
        await store.kv.set('syncCursor', { epoch: 'e', seq: 9 });
        await store.device.detach();
        assert.equal(await store.device.owner(), null);
        assert.equal(await store.kv.get('syncCursor'), undefined);
        assert.equal((await store.rows.lists.list()).length, 1);
        assert.equal(await store.device.unsentCount(), 2);
      });

      it('gives what is left over to no account by itself, not even to the same one', async () => {
        assert.equal(await store.device.isLeftOver(), false, 'what a guest writes is not left over');
        await store.device.adopt(3);
        assert.equal(await store.device.isLeftOver(), false);
        await store.device.detach();
        assert.equal(await store.device.isLeftOver(), true);
        for (const userId of [3, 4]) await assert.rejects(store.device.adopt(userId), { kind: 'other-owner' });
        assert.equal(await store.device.owner(), null);
      });

      it('gives the next account no deletion, and no row that would win over one of its own', async () => {
        await store.device.adopt(3);
        await store.rows.lists.put(list('kept'));
        await store.rows.lists.put(list('kept', 'Edited twice'));
        await store.rows.lists.put(list('gone'));
        await store.rows.lists.remove('gone');
        assert.equal(await store.device.unsentCount(), 2);
        await store.device.detach();
        assert.equal(await store.device.unsentCount(), 1, 'the tombstone would delete a row of the next account');
        const kept = await store.rows.lists.get('kept');
        assert.equal(kept?.name, 'Edited twice');
        assert.equal(kept?.lamport, 0, 'every row of the next account must win');
        assert.equal((await store.rows.lists.put(list('kept', 'Again'))).lamport, 1);
      });

      it('answers nothing any more after Erase', async () => {
        await store.rows.lists.put(list('a'));
        await store.device.erase();
        await assert.rejects(store.rows.lists.list());
        await assert.rejects(store.rows.lists.put(list('b')));
      });
    });

    describe('live queries', () => {
      it('gives the first answer, then a new one after each write that matters', async () => {
        const seen: number[] = [];
        const notes: number[] = [];
        const stop = store.live.watch(async () => (await store.rows.lists.list()).length, (count) => seen.push(count));
        // Hears of the note, and only after the first one would have.
        const stopNotes = store.live.watch(async () => (await store.rows.notes.list()).length, (count) => notes.push(count));
        await until('the first answers', () => seen.length > 0 && notes.length > 0);
        await store.rows.lists.put(list('a'));
        await until('the answer after the list', () => seen.length > 1);
        await store.rows.notes.put({ id: 'n', headwordId: null, text: 'not a list' });
        await until('the answer after the note', () => notes.at(-1) === 1);
        await store.rows.lists.remove('a');
        await until('the answer after the removal', () => seen.length > 2);
        stop();
        stopNotes();
        assert.deepEqual(seen, [0, 1, 0]);
      });

      it('sees rows that the query reads one after the other', async () => {
        const seen: string[] = [];
        const stop = store.live.watch(
          async () => {
            const lists = await store.rows.lists.list();
            const items = await store.rows.listItems.where('listId', 'l1');
            const profile = await store.rows.profile.get('me');
            const due = await store.cards.countDue(100);
            const unsent = await store.device.unsentCount();
            return `${lists.length} ${items.length} ${profile === null ? 0 : 1} ${due} ${unsent}`;
          },
          (text) => seen.push(text),
        );
        await until('the first answer', () => seen.length > 0);
        await store.rows.listItems.put(listItem('i1'));
        await until('the answer after the word', () => seen.length > 1);
        await store.rows.profile.put({ id: 'me', kind: 'person', activeLang: null, explainIn: 'en', lookupsIn: true });
        await until('the answer after the profile', () => seen.length > 2);
        await store.reviews.append(answer('e1'));
        await until('the answer after the practice answer', () => seen.length > 3);
        await store.rows.notes.put({ id: 'n', headwordId: null, text: '' });
        await until('the answer after the note', () => seen.length > 4);
        stop();
        assert.deepEqual(seen, ['0 0 0 0 0', '0 1 0 0 1', '0 1 1 0 2', '0 1 1 1 3', '0 1 1 1 4']);
      });

      it('is silent after stop', async () => {
        const seen: number[] = [];
        const others: number[] = [];
        const stop = store.live.watch(() => store.device.unsentCount(), (count) => seen.push(count));
        const stopOther = store.live.watch(() => store.device.unsentCount(), (count) => others.push(count));
        await until('the first answers', () => seen.length > 0 && others.length > 0);
        stop();
        await store.rows.lists.put(list('a'));
        await until('the answer of the one that goes on', () => others.at(-1) === 1);
        stopOther();
        assert.deepEqual(seen, [0]);
      });

      it('hands a failed query to onError', async () => {
        const failures: unknown[] = [];
        const stop = store.live.watch(
          () => Promise.reject(new Error('query bug')),
          () => assert.fail('a failed query has no answer'),
          (cause) => failures.push(cause),
        );
        await until('the failure', () => failures.length > 0);
        stop();
        assert.match(String(failures[0]), /query bug/);
        assert.equal(failures.length, 1);
      });
    });
  });
}
