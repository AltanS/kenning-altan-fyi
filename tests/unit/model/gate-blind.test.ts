import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { buildBlind } from '../../../scripts/ai-gates/blind';
import { parseItemFile } from '../../../scripts/ai-gates/items';
import type { RunLine } from '../../../scripts/ai-gates/lines';
import { runInNewContext } from 'node:vm';

import { pageName, screensOf, selectionOf, type Screen } from '../../../scripts/ai-gates/read';
import { embed, readerPage } from '../../../scripts/ai-gates/read-page';
import { readerSchema } from '../../../scripts/ai-gates/score';

const sentences = parseItemFile(
  JSON.stringify({
    feature: 'explain-sentence',
    target: 'de',
    seen: false,
    items: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({
      id,
      texts: { de: `Satz ${id}`, en: `Sentence ${id}`, es: 'x', tr: 'y' },
    })),
  }),
  { feature: 'explain-sentence', target: 'de' },
);

const talks = parseItemFile(
  JSON.stringify({
    feature: 'talk',
    target: 'de',
    seen: false,
    items: [
      {
        id: 't',
        scene: {
          id: 't',
          lang: 'de',
          address: 'Sie',
          talk: {
            role: 'Verkäuferin',
            facts: ['Ein Brot kostet 2 Euro.'],
            knows: ['Kuchen haben wir nicht.'],
            lines: ['Ja.', 'Gern.', 'Bitte.'],
            unknown: 'Das weiß ich nicht.',
            opening: 'Guten Tag!',
            close: 'Tschüss!',
            maxTurns: 5,
            matters: [{ id: 'm', answers: [], asks: [] }],
          },
        },
        talks: [['Hallo.', 'Wie sagt man das?', 'Ein Brot.']],
      },
    ],
  }),
  { feature: 'talk', target: 'de' },
);

const items = (feature: string) => (feature === 'talk' ? talks : sentences);

function run(modelId: string, shown: (id: string) => string | null): RunLine[] {
  return ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({
    tier: modelId.includes('gguf') ? 'd' : 'c',
    modelId,
    feature: 'explain-sentence',
    target: 'de',
    source: 'en',
    itemId: id,
    promptHash: 'p',
    itemsHash: 'i',
    shown: shown(id),
    failure: shown(id) === null ? 'not-in-sentence' : null,
    raw: ['litert said something'],
    tokens: 1,
    ms: 1,
    startedAt: '',
  }));
}

const first = run('gemma-4-E4B-it-web@3904d826', (id) => (id === 'a' ? null : 'same = same'));
const second = run('gemma-4-E4B-it-qat-UD-Q4_K_XL@gguf', () => 'same = same');

describe('blind', () => {
  const { blind, key } = buildBlind({ runs: [first, second], seed: 7, items });

  it('names no model, tier, runtime, file or reason', () => {
    assert.doesNotMatch(JSON.stringify(blind), /gemma|e4b|wllama|litert|tier|gguf|not-in-sentence|run-/i);
  });

  it('keeps both outputs, a refused one as null, and says in the key who is who', () => {
    assert.equal(blind.items.length, 6);
    for (const item of blind.items) {
      const { id, A, B } = key.items[item.n];
      const refusedSide = A.modelId === first[0].modelId ? item.A : item.B;
      assert.equal(refusedSide, id.endsWith('|a') ? null : 'same = same');
      assert.notEqual(A.modelId, B?.modelId);
    }
    assert.equal(
      blind.items.find((item) => key.items[item.n].id.endsWith('|b'))?.given,
      'German: Satz b\nEnglish: Sentence b',
    );
  });

  it('puts items and sides in a random order that the seed repeats', () => {
    const again = buildBlind({ runs: [first, second], seed: 7, items });
    assert.deepEqual(again, buildBlind({ runs: [first, second], seed: 7, items }));
    const sides = Object.values(key.items).map((item) => item.A.tier);
    assert.equal(new Set(sides).size, 2);
    const other = buildBlind({ runs: [first, second], seed: 8, items });
    assert.notDeepEqual(
      Object.values(other.key.items).map((item) => item.id),
      Object.values(key.items).map((item) => item.id),
    );
  });

  it('has only A for one run and leaves out what one run has not made', () => {
    assert.ok(buildBlind({ runs: [first], seed: 1, items }).blind.items.every((item) => item.B === undefined));
    assert.equal(buildBlind({ runs: [first, second.slice(1)], seed: 1, items }).skipped, 1);
  });

  it('numbers from 1, or from the given first item, in the same order', () => {
    assert.deepEqual(buildBlind({ runs: [first, second], seed: 7, first: 1, items }), { blind, key, skipped: 0 });
    const later = buildBlind({ runs: [first, second], seed: 7, first: 101, items });
    assert.deepEqual(
      later.blind.items.map((item) => item.n),
      [101, 102, 103, 104, 105, 106],
    );
    assert.deepEqual(Object.keys(later.key.items), ['101', '102', '103', '104', '105', '106']);
    assert.deepEqual(Object.values(later.key.items), Object.values(key.items));
  });

  it('refuses two runs of one model and tier', () => {
    assert.throws(() => buildBlind({ runs: [first, first], seed: 1, items }), /same model/);
  });
});

const turn = (says: string, line: string | null) => ({ says, line, aside: null, ended: false, by: [], ms: 1 });

describe('a talk', () => {
  const talkRun: RunLine[] = [
    {
      ...first[0],
      feature: 'talk',
      source: null,
      itemId: 't#1',
      shown: null,
      turns: [turn('Hallo.', 'Bitte?'), turn('Wie sagt man das?', null), turn('Ein Brot.', 'Gern.')],
    },
  ];
  const { blind } = buildBlind({ runs: [talkRun], seed: 1, items });

  it('is one item with the card and the dialogue', () => {
    assert.deepEqual(blind.items[0].given, {
      role: 'Verkäuferin',
      facts: ['Ein Brot kostet 2 Euro.', 'Kuchen haben wir nicht.'],
      opening: 'Guten Tag!',
    });
    assert.deepEqual(blind.items[0].A, [
      { learner: 'Hallo.', partner: 'Bitte?' },
      { learner: 'Wie sagt man das?', partner: null },
      { learner: 'Ein Brot.', partner: 'Gern.' },
    ]);
  });

  it('gives the reader one screen per partner line, with the silent turn in the dialogue', () => {
    const screens = screensOf([blind], { feature: 'talk', lang: 'de', source: null });
    assert.deepEqual(
      screens.map((screen) => [screen.places.map((place) => place.line), screen.output]),
      [
        [[0], 'Bitte?'],
        [[2], 'Gern.'],
      ],
    );
    assert.match(screens[1].given, /Learner: Wie sagt man das\?\nLearner: Ein Brot\.$/);
    assert.deepEqual(screensOf([blind], { feature: 'talk', lang: 'tr', source: null }), []);
  });
});

const sentenceOf = (screen: Screen) => screen.matched?.text;

function flags(feature: string, from?: string) {
  const made = new Map([
    ['feature', [feature]],
    ['lang', ['de']],
  ]);
  if (from !== undefined) made.set('from', [from]);
  return made;
}

const numbersOf = (places: readonly { n: number }[]) => places.map((place) => place.n).toSorted((a, b) => a - b);

function blocked(): never {
  throw new Error('blocked');
}

const pair = { feature: 'explain-sentence', lang: 'de', source: 'en' } as const;
const other = run('gemma-4-E4B-it-qat-UD-Q4_K_XL@gguf', (id) => (id === 'b' ? 'other = same' : 'same = same'));
const exportOf = (lines: RunLine[], from: number) => buildBlind({ runs: [lines], seed: 3, first: from, items }).blind;
const two = [exportOf(first, 1), exportOf(other, 101)];

describe('the screens of two blind files', () => {
  const screens = screensOf(two, pair);

  it('make one screen of equal outputs, with both places', () => {
    // a: refused in one run. b: two different outputs. c to f: equal.
    assert.equal(screens.length, 7);
    assert.deepEqual(screens.map((screen) => screen.places.length).toSorted(), [1, 1, 1, 2, 2, 2, 2]);
    assert.equal(screens.flatMap((screen) => screen.places).length, 11);
  });

  it('keep two outputs of one sentence next to each other', () => {
    const own = screens.flatMap((screen, index) => (sentenceOf(screen) === 'Satz b' ? [index] : []));
    assert.equal(own.length, 2);
    assert.equal(own[1] - own[0], 1);
  });

  it('split a part at the first " = " and refuse a line without one', () => {
    const made = screensOf(
      [
        exportOf(
          run('m@1', () => 'ein = a = one'),
          1,
        ),
      ],
      pair,
    );
    assert.deepEqual(made[0].matched?.parts, [['ein', 'a = one']]);
    assert.throws(
      () =>
        screensOf(
          [
            exportOf(
              run('m@1', () => 'ein, a'),
              1,
            ),
          ],
          pair,
        ),
      /without " = "/,
    );
  });

  it('refuse one number in two files', () => {
    assert.throws(() => screensOf([two[0], exportOf(other, 6)], pair), /item 6/);
  });

  it('take only the asked feature and source', () => {
    assert.deepEqual(screensOf(two, { ...pair, source: 'tr' }), []);
    assert.deepEqual(screensOf(two, { ...pair, feature: 'translate' }), []);
  });
});

describe('the flags', () => {
  it('need --from where there is a source and refuse it elsewhere', () => {
    assert.equal(pageName(selectionOf(flags('explain-sentence', 'en'))), 'parts-de-from-en');
    assert.equal(pageName(selectionOf(flags('talk'))), 'talk-de');
    assert.throws(() => selectionOf(flags('translate')), /--from is needed/);
    assert.throws(() => selectionOf(flags('more-examples', 'en')), /--from does not go/);
  });
});

interface Dataset {
  verdict?: string;
}

class FakeBlob {
  readonly text: string;
  constructor(parts: string[]) {
    this.text = parts.join('');
  }
}

/** As much of an element as the script of the page uses. */
class FakeElement {
  textContent = '';
  value = '';
  lang = '';
  className = '';
  hidden = false;
  disabled = false;
  download = '';
  dataset: Dataset = {};
  children: FakeElement[] = [];
  private readonly listeners = new Map<string, () => void>();
  private readonly onClick: (element: FakeElement) => void;
  constructor(onClick: (element: FakeElement) => void = () => {}) {
    this.onClick = onClick;
  }
  addEventListener(type: string, listener: () => void) {
    this.listeners.set(type, listener);
  }
  fire(type: string) {
    this.listeners.get(type)?.();
  }
  click() {
    this.fire('click');
    this.onClick(this);
  }
  append(...children: FakeElement[]) {
    this.children.push(...children);
  }
  replaceChildren(...children: FakeElement[]) {
    this.children = children;
  }
  setAttribute() {}
}

/** Runs the script of a page without a browser. */
function opened(page: string, storage: Pick<Storage, 'getItem' | 'setItem'>) {
  const [data, script] = [...page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
  const elements = new Map<string, FakeElement>();
  const saved: { name: string; text: string }[] = [];
  let downloaded = '';
  const element = (id: string) => {
    const found = elements.get(id) ?? new FakeElement();
    elements.set(id, found);
    return found;
  };
  element('data').textContent = data;
  element('unkept').hidden = true;
  const verdicts = ['fine', 'odd', 'wrong'].map((verdict) => {
    const button = element(verdict);
    button.dataset.verdict = verdict;
    return button;
  });
  runInNewContext(script, {
    document: {
      getElementById: element,
      querySelectorAll: () => verdicts,
      createElement: () => new FakeElement((link) => saved.push({ name: link.download, text: downloaded })),
      addEventListener: () => {},
    },
    window: { scrollTo: () => {} },
    localStorage: storage,
    Blob: FakeBlob,
    URL: {
      createObjectURL: (blob: FakeBlob) => {
        downloaded = blob.text;
        return 'blob:x';
      },
      revokeObjectURL: () => {},
    },
    setTimeout: () => 0,
  });
  return { element, saved };
}

const screens = screensOf(two, pair);
const page = readerPage({ ...pair, screens, name: 'parts-de-from-en', id: 'x', help: '' });

function memory() {
  const values = new Map<string, string>();
  return {
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => void values.set(name, value),
  };
}

function start(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  const opening = opened(page, storage);
  opening.element('reader').value = ' Ada ';
  opening.element('reader').fire('input');
  opening.element('go').click();
  return opening;
}

describe('the reader page', () => {
  it('saves one answer for every place, in the reader schema', () => {
    const { element, saved } = start(memory());
    element('note').value = 'a word is missing';
    element('odd').click();
    for (let left = screens.length - 1; left > 0; left -= 1) element('fine').click();
    assert.equal(element('end').hidden, false);
    element('save').click();
    assert.equal(saved[0].name, 'verdicts-parts-de-from-en.json');
    const file = readerSchema.parse(JSON.parse(saved[0].text));
    assert.deepEqual([file.reader, file.feature, file.lang, file.source], ['Ada', 'explain-sentence', 'de', 'en']);
    assert.deepEqual(numbersOf(file.answers), numbersOf(screens.flatMap((screen) => screen.places)));
    const odd = file.answers.filter((answer) => answer.verdict === 'odd');
    assert.deepEqual(numbersOf(odd), numbersOf(screens[0].places));
    assert.ok(odd.every((answer) => answer.note === 'a word is missing'));
  });

  it('keeps the verdicts for the next opening and goes on', () => {
    const storage = memory();
    start(storage).element('wrong').click();
    const again = opened(page, storage);
    assert.equal(again.element('go').textContent, 'Go on');
    again.element('go').click();
    assert.equal(again.element('count').textContent, `2 of ${screens.length}, 1 judged`);
  });

  it('works and warns when the browser keeps nothing', () => {
    const { element } = start({ getItem: blocked, setItem: blocked });
    assert.equal(element('unkept').hidden, false);
    element('fine').click();
    assert.equal(element('count').textContent, `2 of ${screens.length}, 1 judged`);
  });

  it('does not start without a name', () => {
    const { element } = opened(page, memory());
    element('go').click();
    assert.equal(element('count').textContent, '');
  });

  it('lets no text end its script tag, loads nothing and has square corners', () => {
    const hostile = '</script><img src=x onerror=alert(1)>';
    const made = readerPage({
      ...pair,
      screens: [{ places: [{ n: 1, letter: 'A' }], given: hostile, output: hostile }],
      name: 'x',
      id: 'x',
      help: hostile,
    });
    assert.ok(!made.includes(hostile));
    assert.match(made, /default-src 'none'/);
    assert.doesNotMatch(made, /innerHTML|https?:|border-radius: (?!0)/);
    assert.equal(JSON.parse(embed(JSON.stringify(hostile))), hostile);
  });
});
