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
    madeBy: { advanced: 'vendor/writer', fast: 'other/reader', how: 'run', promptVersion: 1, day: '2026-12-26' },
    checked: { solvedBlind: 8, changed: 0, dropped: 0, checks: ['code', 'solved'], keptAgainst: 0 },
    ...over,
  };
}
