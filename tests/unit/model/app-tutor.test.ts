/** The tutor as the app puts it together: what it reads, in which language, and which model it asks. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { COMING_PARTS } from '#app/components/model/coming-parts';
import { explainCopy, type ExplainCopy } from '#app/components/model/explain-copy';
import { createTutorContent } from '#app/components/model/tutor-content';
import { createTutorParts } from '#app/components/model/tutor-parts';
import i18n from '#app/i18n/i18n';
import { createShelf } from '#app/lib/own-course/shelf';
import { MODEL_ROWS, TUTOR_MOVES } from '#app/lib/ai/tutor/ask-table';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import { LANGS } from '#app/lib/lang';
import type { Store } from '#app/lib/store/ports';
import type { CoursePack, Scene } from '#app/lib/tutor/types';
import { createFakeModelPort, FAKE_MODELS, type FakeScript } from '../../support/fake-model-port';
import { aCourse } from '../own-course/courses';
import { NOW, pack, person, storeWith } from '../practice/helpers';

const SCENE: Scene = {
  schema: 1,
  id: 'tr.s1',
  lang: 'tr',
  level: 'A1',
  after: 'tr.a1.01',
  title: { en: 'At the baker', de: 'Beim Bäcker' },
  setting: { en: 'x', de: 'x' },
  partner: { name: 'Ayşe', who: { en: 'x', de: 'x' }, address: 'siz' },
  goals: [],
  turns: [],
  talk: { role: 'Fırıncı', facts: ['Ekmek 10 lira.'], lines: ['Başka bir şey?'], unknown: 'Bilmiyorum.', opening: 'Hoş geldiniz.', close: 'Güle güle.', maxTurns: 8 },
};
const TAG = { id: 'tr.dat', unit: 'tr.a1.01', say: { en: 'x', de: 'x' } };
const COURSE: CoursePack = { ...pack(), tags: [TAG], scenes: [SCENE] };
const courseOf = async (lang: string): Promise<CoursePack | null> => (lang === 'tr' ? COURSE : null);
const noList = async (): Promise<Lexicon | null> => null;
const RULE = { kind: 'rule', lang: 'tr', unitId: 'tr.a1.01' } as const;

interface Setup {
  store?: Store;
  script?: FakeScript;
  copy?: ExplainCopy;
}

async function partsWith({ store, script = [], copy = explainCopy }: Setup = {}) {
  const held = store ?? (await storeWith({ source: 'course' }));
  const port = createFakeModelPort(script);
  const parts = createTutorParts({
    store: held,
    database: 'kenning',
    port,
    content: createTutorContent({ store: held, course: courseOf, lexicon: noList }),
    translate: async ({ text }) => 'meaning of ' + text,
    copy,
    coming: COMING_PARTS,
    now: () => NOW,
  });
  return { ...parts, port, store: held };
}

async function chooseTutor({ kv }: Store): Promise<void> {
  const { ref, connection } = FAKE_MODELS.middle;
  await kv.set('aiConnections', [connection]);
  await kv.set('aiRoles', { tutor: ref, fast: null, advanced: null });
}

describe('what the tutor reads', () => {
  it('is our course and then the own ones, with the mistakes of both, and the scenes', async () => {
    const store = await storeWith();
    await createShelf({ store, now: () => NOW }).save({ course: aCourse(), origin: { from: 'made' } });
    const { units, scenes } = createTutorContent({ store, course: courseOf, lexicon: noList });
    const own = await createShelf({ store }).parts('tr');
    const read = await units('tr');
    assert.ok(own.units.length > 0 && own.tags.length > 0);
    assert.deepEqual(read.units, [...COURSE.units, ...own.units]);
    assert.deepEqual(read.tags, [TAG, ...own.tags]);
    assert.deepEqual(await scenes('tr'), [SCENE]);
    assert.deepEqual([await units('es'), await scenes('es')], [{ units: [], tags: [] }, []]);
  });
});

describe('the tutor of the app', () => {
  it('asks the model that has the role, and nobody while no model has it', async () => {
    const { tutor, port, store } = await partsWith({ script: [{ text: 'It takes "-e".' }] });
    assert.equal(await tutor.model(), null);
    assert.deepEqual(await tutor.ask(RULE, { question: null }), { state: 'no-model' });
    await chooseTutor(store);
    assert.equal((await tutor.model())?.ref.model, FAKE_MODELS.middle.ref.model);
    const answer = await tutor.ask(RULE, { question: null });
    assert.equal(answer.state === 'ok' && answer.value, 'It takes {-e}.');
    assert.deepEqual(port.asked.map(({ ref }) => ref), [FAKE_MODELS.middle.ref]);
  });

  it('shows nothing that a guard stops', async () => {
    const { tutor, store } = await partsWith({ script: () => ({ text: 'Bu kelime evde ve okulda çok kullanılır, çünkü yer gösterir.' }) });
    await chooseTutor(store);
    const shown: string[] = [];
    const answer = await tutor.ask(RULE, { question: null, onSentence: (text) => shown.push(text) });
    assert.deepEqual([answer, shown], [{ state: 'refused', failure: 'wrong-language' }, []]);
  });

  it('gives a talk its scene from the course pack, and opens none that is not in it', async () => {
    const { tutor, store, port } = await partsWith();
    await chooseTutor(store);
    const talk = await tutor.openTalk({ kind: 'scene', lang: 'tr', sceneId: SCENE.id });
    assert.equal(await talk?.prepare(), 'ready');
    assert.equal(talk?.opening, 'Hoş geldiniz.');
    assert.equal(await tutor.openTalk({ kind: 'scene', lang: 'tr', sceneId: 'tr.s2' }), null);
    assert.deepEqual(port.asked, []);
  });

  it('knows what our tests found', async () => {
    const { tutor } = await partsWith();
    const lines = MODEL_ROWS.flatMap(({ family, cls }) => TUTOR_MOVES.flatMap((move) => LANGS.map((lang) => tutor.infoOf({ family, cls, move, lang }))));
    assert.ok(lines.some(({ standing, samples }) => standing !== 'untested' && samples !== null), 'no model has a result');
  });
});

describe('the copy in the language of the explanations', () => {
  it('is there before the tutor writes with it', async () => {
    const store = await storeWith({ source: 'course' });
    await store.rows.profile.put({ ...person, explainIn: 'de' });
    const steps: string[] = [];
    const copy: ExplainCopy = {
      load: async (lang) => void steps.push('load ' + lang),
      slotText: ({ key }) => key,
      wishText: ({ lang }) => {
        steps.push('write ' + lang);
        return 'a wish';
      },
    };
    const { tutor } = await partsWith({ store, copy });
    assert.equal((await tutor.courseWish(RULE))?.request, 'a wish');
    await tutor.written(RULE);
    assert.deepEqual(steps, ['load de', 'write de', 'load de']);
  });

  it('comes for a page in the other language, and the page keeps its own', async () => {
    i18n.removeResourceBundle('de', 'tutor');
    i18n.removeResourceBundle('de', 'word');
    await explainCopy.load('de');
    assert.equal(i18n.language, 'en');
    const wish = i18n.getResource('de', 'tutor', 'wish.rule');
    assert.equal(explainCopy.wishText({ key: 'tutor:wish.rule', values: { title: 'der Dativ' }, lang: 'de' }), String(wish).replace('{{title}}', 'der Dativ'));
    assert.equal(explainCopy.slotText({ key: 'tense.de.pres', person: 'ich' }, 'de'), i18n.getResource('de', 'word', 'tense.de.pres') + ', ich');
    assert.equal(explainCopy.slotText({ key: 'slot.de.pl' }, 'de'), i18n.getResource('de', 'word', 'slot.de.pl'));
  });
});
