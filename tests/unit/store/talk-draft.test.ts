/**
 * The talk under way: it survives a reload, and nobody but this reader on this device ever sees it.
 * ai-values.test.ts looks for it in everything that leaves the device.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { TutorDraft } from '#app/lib/ai/tutor/contracts';
import { KenningDb } from '#app/lib/store/db';
import { HIDDEN_KV } from '#app/lib/store/maker-keys';
import { talkDrafts } from '#app/lib/store/talk-draft';
import { FakeServer } from '../sync/fake-server';
import { newPhone, type Phone } from '../sync/phone';

const HOUR = 60 * 60 * 1000;
const START = 1_800_000_000_000;

const draft: TutorDraft = {
  anchor: { kind: 'free', lang: 'de', topic: 'My weekend' },
  startedAt: START,
  lines: [
    { who: 'partner', text: 'Hallo!' },
    { who: 'learner', text: 'Guten Tag' },
  ],
};

let phone: Phone;

beforeEach(async () => {
  phone = await newPhone(new FakeServer());
});

const at = (now: number) => talkDrafts(phone.name, () => now);

async function valueIn(name: string) {
  const db = new KenningDb({ name });
  try {
    return (await db.kv.get(HIDDEN_KV.tutorDraft))?.value;
  } finally {
    db.close();
  }
}

describe('the draft of a talk', () => {
  it('is there after a reload, and gone when the talk is over', async () => {
    assert.equal(await at(START).read(), null);
    await at(START).write(draft);
    assert.deepEqual(await at(START + HOUR).read(), draft);
    await at(START + HOUR).clear();
    assert.equal(await at(START + HOUR).read(), null);
  });

  it('holds the newest line, and does not come back after the end, also when nobody waits for a write', async () => {
    const drafts = at(START);
    void drafts.write(draft);
    void drafts.write({ ...draft, lines: [...draft.lines, { who: 'partner', text: 'Bitte?' }] });
    assert.equal((await drafts.read())?.lines.length, 3);
    void drafts.write(draft);
    void drafts.clear();
    assert.equal(await drafts.read(), null);
  });

  it('is deleted after a day', async () => {
    await at(START).write(draft);
    assert.equal(await at(START + 25 * HOUR).read(), null);
    assert.equal(await valueIn(phone.name), undefined);
  });

  it('counts as none when it cannot be read, and its words are in no error', async () => {
    const db = new KenningDb({ name: phone.name });
    await db.kv.put({ key: HIDDEN_KV.tutorDraft, value: '{"lines": "Guten Tag, cut in the mid' });
    db.close();
    assert.equal(await at(START).read(), null);
  });

  it('is never written into words that are left over', async () => {
    await phone.store.device.detach();
    await at(START).write(draft);
    assert.equal(await valueIn(phone.name), undefined);
  });
});
