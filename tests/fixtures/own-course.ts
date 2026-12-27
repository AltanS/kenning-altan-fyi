/** A small course that passes every check, to break in one place at a time. */
import type { OwnCourse, OwnItem, OwnPart } from '#app/lib/own-course/format';

const PLACES = ['Ankara', 'İzmir', 'Bursa', 'Konya', 'Adana', 'Mersin', 'Sivas', 'Kars'];

export function sampleItem(id: string, place = 'Ankara'): OwnItem {
  return {
    id,
    type: 'gap',
    before: null,
    other: [],
    situation: null,
    meaning: `Ali lives in ${place}.`,
    why: null,
    sentence: `Ali ${place} ___.`,
    hint: 'oturmak',
    answers: ['oturuyor'],
    wrong: [{ answer: 'oturuyorum', mistake: 'person' }],
  };
}

export function samplePart(over: Partial<OwnPart> = {}): OwnPart {
  return {
    id: 'p1',
    title: 'At home',
    goal: 'Say where you are.',
    rule: {
      short: 'The ending says where.',
      body: 'Put {-de} on a place.',
      table: { head: ['ev', 'okul'], rows: [['ev|de|', 'okul|da|']] },
      examples: [
        { target: 'Ev|de|yim.', meaning: 'I am at home.' },
        { target: 'Okul|da|sın.', meaning: 'You are at school.' },
      ],
      mixUp: null,
    },
    mistakes: [{ id: 'person', say: 'The ending must fit the person.' }],
    words: [{ word: 'ev', meaning: 'house' }],
    items: PLACES.map((place, index) => sampleItem(`ex000${index + 1}`, place)),
    ...over,
  };
}

const ID_LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** 16 letters and digits, new with every call, so two cases never share a course. */
export function newId(): string {
  return Array.from({ length: 16 }, () => ID_LETTERS.charAt(Math.floor(Math.random() * ID_LETTERS.length))).join('');
}

/** Each one has a title of its own, or the second would be a copy of the first. */
export function sampleCourse(over: Partial<OwnCourse> = {}): OwnCourse {
  const id = newId();
  return {
    schema: 1,
    kind: 'own-course',
    id,
    version: 1,
    lang: 'tr',
    explainIn: 'en',
    level: 'A1',
    title: `Where something is ${id}`,
    goal: 'Say where a thing is.',
    name: 'bulunma durumu, locative',
    assumes: ['the letters'],
    tags: ['locative'],
    notHere: '',
    rough: false,
    from: null,
    parts: [samplePart()],
    dialogue: {
      title: 'On the phone',
      setting: 'Two friends talk.',
      lines: [
        { who: 'Ayşe', text: 'Neredesin?', meaning: 'Where are you?' },
        { who: 'Can', text: 'Ev|de|yim.', meaning: 'I am at home.' },
      ],
    },
    madeBy: { advanced: { via: 'openrouter', model: 'vendor/writer' }, fast: { via: 'openrouter', model: 'other/reader' }, how: 'run', promptVersion: 1, day: '2026-12-26' },
    checked: { solvedBlind: 8, changed: 0, dropped: 0, checks: ['code', 'solved'], keptAgainst: 0, unfinished: [] },
    ...over,
  };
}

const asked = {
  before: { who: 'Ayşe', text: 'Neredesin?', meaning: 'Where are you now?' },
  other: [],
  situation: 'Your friend calls you.',
  why: 'Because of {ev}.',
  meaning: 'I am at home.',
};

interface SampleKinds {
  choose: Extract<OwnItem, { type: 'choose' }>;
  order: Extract<OwnItem, { type: 'order' }>;
  translate: Extract<OwnItem, { type: 'translate' }>;
}

/** One exercise of each other kind. The gap is `sampleItem`. */
export const sampleKinds: SampleKinds = {
  choose: {
    ...asked,
    id: 'ex0009',
    type: 'choose',
    sentence: 'Ben ___ değilim.',
    hint: 'okul',
    answers: ['okulda'],
    wrong: [
      { answer: 'okulde', mistake: 'person' },
      { answer: 'okula', mistake: 'person' },
    ],
  },
  order: { ...asked, id: 'ex0010', type: 'order', chips: ['evdeyim', 'şimdi', 'ben'], answers: ['Ben şimdi evdeyim', 'Şimdi ben evdeyim'], wrong: [] },
  translate: {
    ...asked,
    id: 'ex0011',
    type: 'translate',
    answers: ['(Ben) [evdeyim|evimdeyim].'],
    other: [{ answer: '[Evde|Burada] duruyorum.', says: 'It says that you {stand} there.' }],
    wrong: [{ answer: 'Ben evim.', mistake: 'person' }],
  },
};

/** A course that has something in every field, for a page that must not leave one out. */
export function fullCourse(): OwnCourse {
  const part = samplePart();
  const side = { one: { target: 'ev|de|', meaning: 'at home', says: 'It {rests}.' }, other: { target: 'ev|e|', meaning: 'to home', says: 'It moves.' } };
  const { choose, order, translate } = sampleKinds;
  const second = samplePart({
    id: 'p2',
    title: 'At school',
    goal: 'Say where {others} are.',
    rule: { ...part.rule, short: 'The place comes first.', body: 'First text.\n\nSecond text.' },
    mistakes: [{ id: 'place', say: 'The {place} is another one.' }],
    items: part.items.map(({ id }, at) => ({ ...sampleItem(`two${id.slice(3)}`, `Yer${at}`), wrong: [{ answer: 'oturuyoruz', mistake: 'place' }] })),
  });
  return sampleCourse({
    version: 3,
    level: 'B1',
    assumes: ['the letters', 'the {ben} form'],
    tags: ['locative', 'where am I'],
    notHere: 'The way {to} a place is not in it.',
    rough: true,
    from: { id: 'abcdefgh12345678', version: 41 },
    parts: [{ ...part, rule: { ...part.rule, mixUp: side }, items: [...part.items, choose, order, translate] }, second],
    madeBy: { advanced: { via: 'openrouter', model: 'vendor/writer' }, fast: { via: 'openrouter', model: 'other/reader' }, how: 'paste', promptVersion: 42, day: '2026-11-05' },
    checked: { solvedBlind: 43, changed: 44, dropped: 45, checks: ['code', 'solved', 'wrong-answers', 'read'], keptAgainst: 46, unfinished: ['p2'] },
  });
}
