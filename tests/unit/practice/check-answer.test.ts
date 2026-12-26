import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  checkAnswer,
  revealAnswer,
  type AnswerTask,
  type Checked,
} from '#app/components/practice/session/check-answer';
import { rightAnswerOf, writtenLine } from '#app/components/practice/session/written-line';
import { plain } from '#app/lib/lang';
import type { ErrorTag, RecallKey, TranslateItem } from '#app/lib/tutor/types';
import { content, gap, pack, unit } from './helpers';

const tag: ErrorTag = {
  id: 'tr.case.loc-for-dat',
  unit: 'tr.a1.01',
  say: { en: 'The ending -de says where something is.', de: 'Die Endung -de sagt, wo etwas ist.' },
};
const sources = {
  content: content({ course: { state: 'ready', pack: { ...pack(), tags: [tag] } } }),
  setup: { explainIn: 'en' },
} as const;
const course = unit(1);

const gapTask: AnswerTask = {
  kind: 'exercise',
  item: gap('g', { wrong: [{ answer: 'evde', tag: tag.id }] }),
  recordKey: 's:tr:tr.a1.01',
  unit: course,
  word: null,
};
const sentence: TranslateItem = {
  type: 'translate',
  id: 't',
  gloss: { en: 'I am going home.' },
  accepted: ['Eve gidiyorum.'],
  wrong: [],
};
const openTask: AnswerTask = { kind: 'exercise', item: sentence, recordKey: 's:tr:tr.a1.01', unit: course, word: null };

function recall(key: Partial<RecallKey> & { lemma: string }): AnswerTask {
  const full: RecallKey = { gender: null, article: null, also: [], near: [], ...key };
  return {
    kind: 'recall',
    word: {
      itemKey: 'x',
      lemma: full.lemma,
      article: full.article,
      gloss: { text: 'bill', lang: 'en' },
      hint: null,
      isMachineGuess: false,
      key: full,
      context: null,
    },
  };
}

const check = (task: AnswerTask, typed: string): Checked => checkAnswer(task, { typed, isNudged: false }, sources);

describe('a miss', () => {
  it('shows the whole word the learner wrote, the right one and the rule behind it', () => {
    const checked = check(gapTask, 'de');
    assert.ok(checked.kind === 'verdict' && checked.verdict.kind === 'miss');
    const { given, right, say, linkToRule } = checked.feedback;
    assert.deepEqual([given, right, say, linkToRule], ['evde', 'eve', tag.say.en, true]);
  });

  it('says nothing about a text when the learner asked for the answer', () => {
    const { given, right } = revealAnswer(gapTask, sources);
    assert.deepEqual([given, right], ['', 'eve']);
  });
});

describe('a slip in the spelling', () => {
  const big: AnswerTask = {
    ...gapTask,
    item: gap('b', {
      sentence: '___ evler çok pahalı.',
      cue: 'büyük',
      accepted: ['Büyük'],
      wrong: [{ answer: 'büyükler', tag: tag.id }],
    }),
  };
  const read = (task: AnswerTask, typed: string) => {
    const checked = checkAnswer(task, { typed, isNudged: true }, sources);
    assert.ok(checked.kind === 'verdict', typed);
    const { say, note, linkToRule } = checked.feedback;
    return { kind: checked.verdict.kind, letters: checked.letters, says: [say, note], linkToRule };
  };

  it('is answered with the letter and without the rule of the unit, and counts as right', () => {
    assert.deepEqual(read(big, 'büyuk'), {
      kind: 'correct',
      letters: { right: 'Büy|ü|k', letters: [{ right: 'ü', given: 'u' }] },
      says: [null, null],
      linkToRule: false,
    });
  });

  it('is not seen in a named mistake or in another word, which keep their rule', () => {
    assert.deepEqual(read(big, 'büyükler'), { kind: 'miss', letters: null, says: [tag.say.en, null], linkToRule: true });
    assert.deepEqual(read(big, 'evler'), { kind: 'miss', letters: null, says: [course.rule.short.en, null], linkToRule: true });
  });

  it('is not seen where the marks are the lesson', () => {
    const strict = { ...big, item: { ...big.item, strict: true as const } };
    assert.equal(read(strict, 'büyuk').letters, null);
  });

  it('is found in an own word too', () => {
    assert.equal(read(recall({ lemma: 'gürültü' }), 'gürultü').letters?.right, 'gür|ü|ltü');
  });
});

describe('an open sentence', () => {
  it('that is not in the key is not checked, never a miss', () => {
    const checked = check(openTask, 'Şimdi evime dönüyorum.');
    assert.ok(checked.kind === 'verdict');
    assert.equal(checked.verdict.kind, 'not-checked');
    assert.equal(checked.feedback.frame, 'not-checked');
  });
});

describe('the article of an own word', () => {
  const german = { ...sources, content: content({ lang: 'de', course: { state: 'none' } }) };
  const isUnknown = (task: AnswerTask, typed: string): boolean => {
    const checked = checkAnswer(task, { typed, isNudged: false }, german);
    assert.ok(checked.kind === 'verdict' && checked.verdict.kind === 'correct', typed);
    return checked.isArticleUnchecked;
  };

  it('is not called right when the word list does not know it', () => {
    assert.equal(isUnknown(recall({ lemma: 'Rechnung' }), 'der Rechnung'), true);
    assert.equal(isUnknown(recall({ lemma: 'Rechnung' }), 'Rechnung'), false);
  });

  it('is checked when the word list knows it', () => {
    assert.equal(isUnknown(recall({ lemma: 'Rechnung', gender: 'f', article: 'die' }), 'die Rechnung'), false);
  });

  it('of a synonym is checked only when the list has the synonym too', () => {
    const lift = { lemma: 'Aufzug', gender: 'm', article: 'der', also: ['Lift'] } as const;
    assert.equal(isUnknown(recall({ ...lift, also: ['Lift'] }), 'der Lift'), true);
    const alsoKeys = [{ lemma: 'Lift', gender: 'm', article: 'der' }] as const;
    assert.equal(isUnknown(recall({ ...lift, also: ['Lift'], alsoKeys: [...alsoKeys] }), 'der Lift'), false);
  });
});

describe('a written line', () => {
  const setup = { glossLang: 'en', explainIn: 'en' } as const;

  it('puts the answer in ink into its sentence', () => {
    const line = writtenLine({ id: '1', task: gapTask, answer: rightAnswerOf(gapTask, 'tr'), status: 'right', setup });
    assert.deepEqual(
      line?.parts.map(({ text, inked }) => [plain(text), inked]),
      [
        ['eve', true],
        [' gidiyorum.', false],
      ],
    );
    assert.deepEqual(line?.gloss, { text: 'I am going home.', lang: 'en' });
  });

  it('shows a noun with its article', () => {
    assert.equal(rightAnswerOf(recall({ lemma: 'Rechnung', gender: 'f', article: 'die' }), 'de'), 'die Rechnung');
  });
});
