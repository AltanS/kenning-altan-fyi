import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formTable } from '#app/components/practice/session/form-table';
import { lineNote } from '#app/components/practice/session/line-status';
import type { LineStatus } from '#app/components/practice/session/written-line';
import { dayLabel } from '#app/components/practice/text/day-label';
import { quote, SLOT } from '#app/components/practice/text/fill';
import { reasonText } from '#app/components/practice/text/reason-text';
import { slotName } from '#app/components/practice/text/slot-label';
import { LANGS, type Lang } from '#app/lib/lang';
import { localDay } from '#app/lib/store/entry-id';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { loadCorpus } from '../../../scripts/content/load';
import { learningDay, type StepReason } from '#app/lib/tutor/types';
import { answer } from '../tutor/events';
import { copy, TODAY, unit } from './helpers';

const nameOf = (slot: string, { lang, lng = 'en' }: { lang: Lang; lng?: 'en' | 'de' }): string => {
  const { pronoun, rest } = slotName({ slot, lang, t: copy('session', lng) });
  return `${pronoun}${rest}`;
};

/** Every form that an exercise asks for or a table of forms shows, as "tr dat.sg". */
function slotsOfContent(): Set<string> {
  const { units, concepts } = loadCorpus('content');
  const asked = units.flatMap(({ value }) =>
    value.items.flatMap((item) => (item.type === 'form' ? [`${value.lang} ${item.slot}`] : [])),
  );
  const listed = concepts
    .flatMap(({ value }) => value)
    .flatMap(({ words }) =>
      Object.entries(words).flatMap(([lang, { forms }]) => Object.keys(forms).map((slot) => `${lang} ${slot}`)),
    );
  return new Set([...asked, ...listed]);
}
const SLOTS = [...slotsOfContent()];

const nameOfPair = (pair: string, lng: 'en' | 'de'): string => {
  const [lang = '', slot = ''] = pair.split(' ');
  return nameOf(slot, { lang: LANGS.find((one) => one === lang) ?? 'en', lng });
};

/** A form with a person that is not "my" or "your", and the one past of English. An infinitive has no time. */
const VERB_FORM =
  /^\S+ (?:past$|(?!poss\.)(?:\S+\.)(?:[123](?:sg|pl)|i|you|she|we|they|ich|du|er|wir|ihr|sie|yo|tu|el|nosotros|vosotros|ellos)$)/u;
/** "I am" and "Ich bin" say it with their own verb. */
const TIMES = {
  en: /: .*(?:now|in general|in the present|in the past|\b(?:am|are|is))$/iu,
  de: /: .*(?:jetzt|allgemein|in der Gegenwart|in der Vergangenheit|\b(?:bin|bist|ist|sind|seid))$/iu,
} as const;

const dayAt = (distance: number) => dayLabel({ day: TODAY + distance, today: TODAY, uiLanguage: 'en' });
const reasonOn = (reason: StepReason, { today = TODAY, lng = 'en' }: { today?: number; lng?: 'en' | 'de' } = {}) =>
  reasonText(reason, {
    today,
    uiLanguage: lng,
    explainIn: lng,
    units: [unit(1)],
    ownTitle: null,
    t: copy('practice', lng),
  });
const page = (day: string | null, lookups = 1): StepReason => ({
  kind: 'origin',
  origin: { kind: 'page', entryId: null, day },
  lookups,
});
const fromPage = (day: string | null, lookups: number) => reasonOn(page(day, lookups));

describe('the name of a form', () => {
  it('asks a question for a Turkish case and never shows the slot id', () => {
    assert.equal(nameOf('dat.sg', { lang: 'tr' }), 'Where to?');
    assert.equal(nameOf('dat.sg', { lang: 'tr', lng: 'de' }), 'Wohin?');
    assert.equal(nameOf('something.new', { lang: 'tr' }), copy('session')('slot.other'));
  });

  it('is the person in the learned language, and the time', () => {
    assert.equal(nameOf('pres.ich', { lang: 'de' }), 'ich, in the present');
    assert.equal(nameOf('indef.tu', { lang: 'es' }), 'tú, once in the past');
    assert.equal(nameOf('neg.she', { lang: 'en' }), 'she, not, in general');
    assert.equal(nameOf('question.2sg', { lang: 'tr' }), 'you, a question, now');
    assert.equal(nameOf('neg.yor.1sg', { lang: 'tr', lng: 'de' }), 'ich, nicht, jetzt');
  });

  it('names the time of every form of a verb, in both languages', () => {
    const verbForms = SLOTS.filter((pair) => VERB_FORM.test(pair));
    assert.ok(verbForms.length > 40);
    for (const lng of ['en', 'de'] as const) {
      const timeless = verbForms
        .map((pair) => `${pair}: ${nameOfPair(pair, lng)}`)
        .filter((line) => !TIMES[lng].test(line));
      assert.deepEqual(timeless, []);
    }
  });

  it('is there for every form of the courses and the word list, in both languages', () => {
    assert.ok(SLOTS.length > 50);
    for (const lng of ['en', 'de'] as const) {
      const other = copy('session', lng)('slot.other');
      assert.deepEqual(
        SLOTS.filter((pair) => nameOfPair(pair, lng) === other),
        [],
      );
    }
  });
});

const said = (template: string, typed: string): string => {
  const quoted = quote(template, typed);
  return quoted.text.replace(SLOT, quoted.answer);
};

describe('an answer inside a sentence of the interface', () => {
  const here = copy('session')('here', { answer: SLOT });
  const chose = copy('session', 'de')('chose', { given: SLOT });

  it('has one full stop, also when the answer is a sentence', () => {
    assert.equal(said(here, 'okula'), 'Here it is okula.');
    assert.equal(said(here, 'Ich bin müde.'), 'Here it is Ich bin müde.');
    assert.equal(said(here, 'Wo wohnst du?'), 'Here it is Wo wohnst du?');
  });

  it('does not stop in the middle', () => {
    assert.equal(said(chose, 'Ich ist müde.'), 'Du hast Ich ist müde gewählt.');
    assert.equal(said(chose, 'Wo du wohnst?'), 'Du hast Wo du wohnst? gewählt.');
  });
});

describe('a day next to today', () => {
  it('is a weekday within a week and a date beyond it', () => {
    assert.deepEqual([dayAt(0).kind, dayAt(-1).kind, dayAt(1).kind], ['today', 'yesterday', 'tomorrow']);
    assert.deepEqual(dayAt(-6), { kind: 'date', text: 'Sunday' });
    assert.deepEqual(dayAt(-7), { kind: 'date', text: 'December 19' });
  });
});

describe('why a word is on the page', () => {
  it('names the day of the lookup, how often, or neither when it is not known', () => {
    assert.equal(fromPage('2026-12-25', 1), 'From your page, yesterday');
    assert.equal(fromPage('2026-12-25', 3), 'Looked up on 3 days');
    assert.equal(fromPage(null, 1), 'From your page');
  });

  it('never names a later day: the page has a new day at midnight, and practice at four', () => {
    for (const minutes of [0, 6, 90, 239, 240, 600, 1439]) {
      const at = Date.UTC(2026, 11, 27, 0, minutes);
      const today = learningDay(at, 0);
      const texts = (['en', 'de'] as const).map((lng) => reasonOn(page(localDay(at, 0)), { today, lng }));
      assert.deepEqual(texts, ['From your page, today', 'Von deiner Seite, heute'], `minute ${minutes}`);
    }
  });

  it('calls the evening before today until four, and yesterday after that', () => {
    const texts = [3, 4].map((hour) =>
      reasonOn(page('2026-12-26'), { today: learningDay(Date.UTC(2026, 11, 27, hour), 0) }),
    );
    assert.deepEqual(texts, ['From your page, today', 'From your page, yesterday']);
  });

  it('names no later day for a miss from a device whose clock is ahead', () => {
    assert.equal(reasonOn({ kind: 'missed', day: TODAY + 1 }), 'Was hard today');
    assert.equal(reasonOn({ kind: 'missed', day: TODAY - 1 }), 'Was hard yesterday');
  });
});

describe('what stands beside a solved line', () => {
  const itemKey = 's:tr:tr.a1.01';
  const note = (status: LineStatus, ratings: ('good' | 'again')[], isFinal = true) => {
    const events = ratings.map((rating, index) => answer({ id: `${index}`, itemKey, day: TODAY, rating }));
    return lineNote({
      line: { status },
      card: foldCard(itemKey, events) ?? undefined,
      today: TODAY,
      isFinal,
      t: copy('session'),
    });
  };

  it('names no day while the session runs, because the next answer to the same rule can move it', () => {
    for (const ratings of [['good'], ['good', 'good'], ['good', 'again']] as const)
      assert.deepEqual(note('right', [...ratings], false), { icon: 'check', text: 'Right' });
    assert.deepEqual(note('missed', ['again'], false), { icon: 'again', text: 'Retry' });
    assert.match(note('right', ['good'])?.text ?? '', /^Back /u);
  });

  it('says how the answer went also before its card is written', () => {
    const line = { status: 'right' } as const;
    const running = lineNote({ line, card: undefined, today: TODAY, isFinal: false, t: copy('session') });
    assert.equal(running?.text, 'Right');
  });

  it('never puts the tick on a missed line, also when one miss does not reset the rule', () => {
    const missed = note('missed', ['again', 'good', 'good']);
    assert.equal(missed?.icon, 'again');
    assert.match(missed?.text ?? '', /^Back/u);
    assert.equal(note('right', ['again', 'good', 'good'])?.icon, 'check');
  });

  it('says that the learner judged it', () => {
    assert.equal(note('judged', ['good'])?.text, 'You judged it');
  });

  it('promises nothing while the card is not known', () => {
    assert.equal(
      lineNote({ line: { status: 'right' }, card: undefined, today: TODAY, isFinal: true, t: copy('session') }),
      null,
    );
  });
});

describe('the table of forms', () => {
  const word = {
    lemma: 'okul',
    forms: { pl: 'okul|lar|', 'loc.sg': 'okul|da|', 'dat.sg': 'okul|a|', 'dat.pl': 'okullar|a|' },
  };

  it('holds the cases of one number and marks the one that was asked', () => {
    const rows = formTable({ word, slot: 'dat.sg', answer: 'okula' });
    assert.deepEqual(
      rows.map(({ slot, isAsked }) => [slot, isAsked]),
      [
        [null, false],
        ['dat.sg', true],
        ['loc.sg', false],
      ],
    );
  });

  it('goes from "ich" to "sie", in whatever order the pack keeps the forms', () => {
    const forms = {
      'pres.du': 'schl|ä|fst',
      'pres.er': 'schl|ä|ft',
      'pres.ich': 'schlaf|e|',
      'pres.ihr': 'schlaf|t|',
      'pres.sie': 'schlaf|en|',
      'pres.wir': 'schlaf|en|',
    };
    const rows = formTable({ word: { lemma: 'schlafen', forms }, slot: 'pres.du', answer: 'schläfst' });
    assert.deepEqual(
      rows.map(({ slot }) => slot),
      [null, 'pres.ich', 'pres.du', 'pres.er', 'pres.wir', 'pres.ihr', 'pres.sie'],
    );
  });

  it('is empty when there is nothing to compare with', () => {
    assert.deepEqual(formTable({ word, slot: 'pl', answer: 'okullar' }), []);
    assert.deepEqual(formTable({ word: null, slot: 'dat.sg', answer: 'okula' }), []);
  });
});
