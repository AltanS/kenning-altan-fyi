/** One question to the tutor, and every way it can end. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createAskRun, type AskAnchor, type AskRun, type AskState } from '#app/components/model/ask-run';
import { AI_PROBLEMS } from '#app/lib/ai/model/port';
import type { AskOptions, TutorAnswer, TutorBlock } from '#app/lib/ai/tutor/contracts';
import { GEMMA, markOf, okAnswer, smallTutor, SONNET, type SmallTutorOptions } from './small-tutor';

const OKUL: AskAnchor = { kind: 'word', lang: 'tr', lemma: 'okul', itemId: null, conceptId: null };
const PLURAL: TutorBlock = { kind: 'written', from: 'word-list', text: '{okul|lar|} plural', unitId: null };
const ARRIVAL = { doneBytes: 1, totalBytes: 2, isPaused: false };

function start(options: SmallTutorOptions = {}, anchor = OKUL) {
  const small = smallTutor({ written: [PLURAL], ...options });
  const faults: unknown[] = [];
  const { tutor, notes, arrival } = small.services;
  const run = createAskRun({ anchor, tutor, notes, arrival, onFault: (cause) => faults.push(cause) });
  const steps: AskState['step'][] = [];
  run.subscribe(() => steps.push(run.read().step));
  return { ...small, run, faults, steps };
}

/** The state, when it is the one the test speaks of. */
function at<Step extends AskState['step']>(run: AskRun, step: Step): Extract<AskState, { step: Step }> {
  const state = run.read();
  const isIt = (found: AskState): found is Extract<AskState, { step: Step }> => found.step === step;
  if (!isIt(state)) throw new Error(`The run is at "${state.step}" and not at "${step}".`);
  return state;
}

const notYet = (): void => undefined;

/** An answer that waits until the test lets it go. */
function held() {
  let resolve: (answer: TutorAnswer<string>) => void = notYet;
  const promise = new Promise<TutorAnswer<string>>((end) => {
    resolve = end;
  });
  const seen: AskOptions[] = [];
  return {
    answer: (options: AskOptions) => {
      seen.push(options);
      return promise;
    },
    say: (text: string) => seen.at(-1)?.onSentence?.(text),
    end: (answer: TutorAnswer<string>) => resolve(answer),
    isAborted: () => seen.at(-1)?.signal?.aborted,
  };
}

const says =
  (...sentences: string[]) =>
  ({ onSentence }: AskOptions): Promise<TutorAnswer<string>> => {
    for (const sentence of sentences) onSentence?.(sentence);
    return Promise.resolve(okAnswer(sentences.join(' ')));
  };

const changesItsMind = ({ onSentence }: AskOptions): Promise<TutorAnswer<string>> => {
  onSentence?.('One.');
  return Promise.resolve(okAnswer('Another.\nText.'));
};

const fails = (answer: TutorAnswer<string>) => (): Promise<TutorAnswer<string>> => Promise.resolve(answer);

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe('a question and its answer', () => {
  it('goes from the field to the answer, one whole sentence after the other', async () => {
    const { run, asked, steps } = start({ answers: [says('One.', 'Two.')] });
    await run.open();
    assert.equal(at(run, 'field').model, SONNET);
    run.write('Why?');
    await run.ask('Why?');
    const { question, sentences, mark, noteId } = at(run, 'answer');
    assert.deepEqual({ question, sentences, noteId }, { question: 'Why?', sentences: ['One.', 'Two.'], noteId: null });
    assert.deepEqual(mark, markOf(SONNET));
    assert.deepEqual(asked, ['Why?']);
    assert.deepEqual(steps, ['field', 'field', 'writing', 'writing', 'writing', 'answer']);
  });

  it('takes the final text where it is not what stood there', async () => {
    const { run } = start({ answers: [changesItsMind] });
    await run.ask(null);
    assert.deepEqual(at(run, 'answer').sentences, ['Another.', 'Text.']);
  });

  it('keeps the words of a closed field, and forgets them once they got an answer', async () => {
    const { run } = start({ answers: [says('One.')] });
    await run.open();
    run.write('Why is');
    run.close();
    await run.open();
    assert.equal(at(run, 'field').draft, 'Why is');
    await run.ask('Why is it so?');
    await run.more();
    assert.equal(at(run, 'field').draft, '');
  });

  it('draws nothing of an answer that comes after the box was closed', async () => {
    const late = held();
    const { run } = start({ answers: [late.answer] });
    const asking = run.ask('Why?');
    await settle();
    run.close();
    assert.equal(late.isAborted(), true);
    late.say('One.');
    late.end(okAnswer('One.'));
    await asking;
    at(run, 'closed');
  });
});

describe('where the words go', () => {
  it('sends nothing when the place is another one than the field said', async () => {
    const { run, now, asked } = start({ answers: [says('One.')] });
    await run.open();
    now.model = { ...SONNET, name: 'OpenRouter', maker: 'Anthropic', provider: 'openrouter' };
    await run.ask('Why?');
    assert.deepEqual(asked, []);
    const { model, draft } = at(run, 'field');
    assert.equal(model.name, 'OpenRouter');
    assert.equal(draft, 'Why?');
    await run.ask('Why?');
    assert.deepEqual(asked, ['Why?']);
  });

  it('changes the sentence above an open field when the model changes', async () => {
    const { run, now } = start();
    await run.open();
    run.write('Why?');
    now.model = GEMMA;
    await run.modelsChanged();
    assert.deepEqual([at(run, 'field').model, at(run, 'field').draft], [GEMMA, 'Why?']);
  });
});

describe('without a model', () => {
  it('lets the written voice answer alone', async () => {
    const { run } = start({ model: null });
    await run.open();
    assert.deepEqual(at(run, 'none').written, [PLURAL]);
  });

  it('opens the field as soon as there is a model', async () => {
    const { run, now } = start({ model: null });
    await run.open();
    await run.modelsChanged();
    at(run, 'none');
    now.model = GEMMA;
    await run.modelsChanged();
    at(run, 'field');
  });

  it('holds the question and asks it by itself, once', async () => {
    const { run, now, asked } = start({ model: null, answers: [says('One.')] });
    await run.ask('Why?');
    assert.equal(at(run, 'held').question, 'Why?');
    now.model = SONNET;
    await Promise.all([run.modelsChanged(), run.sheetClosed()]);
    await run.modelsChanged();
    at(run, 'answer');
    assert.deepEqual(asked, ['Why?']);
  });

  it('puts the words back into the field after a sign-in, and sends nothing by itself', async () => {
    const { run, asked } = start({ answers: [says('One.')] });
    await run.resume('Why?');
    assert.deepEqual([at(run, 'field').draft, asked], ['Why?', []]);
  });

  it('gives the question back when the learner chose nobody', async () => {
    const { run, now } = start({ model: null });
    await run.ask('Why?');
    await run.sheetClosed();
    at(run, 'closed');
    now.model = SONNET;
    await run.open();
    assert.equal(at(run, 'field').draft, 'Why?');
  });

  it('waits for the file that is on its way, and asks when it is there', async () => {
    const { run, now, asked } = start({
      model: GEMMA,
      answers: [fails({ state: 'problem', problem: 'not-installed' }), says('One.')],
    });
    now.arrival = ARRIVAL;
    await run.ask('Why?');
    at(run, 'held');
    await run.modelsChanged();
    await run.sheetClosed();
    at(run, 'held');
    assert.equal(asked.length, 1);
    now.arrival = null;
    await run.modelsChanged();
    at(run, 'answer');
  });

  it('does not ask again and again for a file that never came', async () => {
    const { run, asked } = start({ model: GEMMA, answers: [fails({ state: 'problem', problem: 'not-installed' })] });
    await run.ask('Why?');
    await run.modelsChanged();
    await run.modelsChanged();
    assert.equal(at(run, 'problem').problem, 'not-installed');
    assert.equal(asked.length, 1);
  });
});

describe('a model without its connection', () => {
  for (const answer of [{ state: 'no-model' }, { state: 'problem', problem: 'not-connected' }] as const) {
    it(`is asked again only after a tap, after "${answer.state}"`, async () => {
      const { run, asked } = start({ answers: [fails(answer), says('One.')] });
      await run.ask('Why?');
      at(run, 'held');
      await run.modelsChanged();
      await run.modelsChanged();
      assert.equal(asked.length, 1);
      await run.sheetClosed();
      at(run, 'answer');
      assert.equal(asked.length, 2);
    });
  }
});

describe('a sheet that was closed without a repair', () => {
  it('leaves the question in the field and never asks for the sheet a second time', async () => {
    const { run, asked } = start({ answers: [fails({ state: 'no-model' })] });
    await run.ask('Why?');
    const steps: string[] = [];
    run.subscribe(() => steps.push(run.read().step));
    await run.sheetClosed();
    // The screen opens the sheet for every 'held', so there must be none.
    assert.deepEqual(steps, ['writing', 'closed']);
    assert.equal(asked.length, 2);
    await run.open();
    assert.equal(at(run, 'field').draft, 'Why?');
  });
});

describe('a question that got no answer', () => {
  it('leaves the written voice alone when no answer passed the guards', async () => {
    const { run } = start({ answers: [fails({ state: 'refused', failure: 'against-verdict' })] });
    await run.ask('Why?');
    assert.deepEqual(at(run, 'refused').written, [PLURAL]);
  });

  it('shows every problem and can ask the same question again', async () => {
    for (const problem of AI_PROBLEMS.filter((name) => name !== 'not-connected')) {
      const { run, asked } = start({ answers: [fails({ state: 'problem', problem }), says('One.')] });
      await run.ask('Why?');
      const shown = at(run, 'problem');
      assert.deepEqual([shown.question, shown.model], ['Why?', SONNET]);
      await run.again();
      at(run, 'answer');
      assert.deepEqual(asked, ['Why?', 'Why?']);
    }
  });

  it('puts the words back into the field for another way to ask', async () => {
    const { run } = start({ answers: [fails({ state: 'problem', problem: 'refused' })] });
    await run.ask('Why?');
    await run.more();
    assert.equal(at(run, 'field').draft, 'Why?');
  });

  it('says that the model stopped when we made a mistake, and reports it', async () => {
    const { run, faults } = start();
    await run.ask('Why?');
    assert.equal(at(run, 'problem').problem, 'failed');
    assert.equal(faults.length, 1);
  });
});

describe('stop', () => {
  it('keeps the whole sentences that stand there, with their mark', async () => {
    const late = held();
    const { run } = start({ answers: [late.answer] });
    const asking = run.ask('Why?');
    await settle();
    late.say('One.');
    run.stop();
    const { sentences, mark } = at(run, 'answer');
    assert.deepEqual([sentences, mark], [['One.'], markOf(SONNET)]);
    assert.equal(late.isAborted(), true);
    late.end({ state: 'problem', problem: 'stopped' });
    await asking;
    at(run, 'answer');
  });

  it('gives the question back when nothing stands there yet', async () => {
    const late = held();
    const { run } = start({ answers: [late.answer] });
    void run.ask('Why?');
    await settle();
    run.stop();
    assert.equal(at(run, 'field').draft, 'Why?');
  });

  it('closes when the question was a button and not a text', async () => {
    const late = held();
    const { run } = start({ answers: [late.answer] });
    void run.ask(null);
    await settle();
    run.stop();
    at(run, 'closed');
  });
});

describe('what the learner does with an answer', () => {
  it('keeps it as a note, once', async () => {
    const { run, kept } = start({ answers: [says('One.', 'Two.')] });
    await run.ask('Why?');
    const { id } = at(run, 'answer');
    await Promise.all([run.keep(id), run.keep(id)]);
    await run.keep(id);
    assert.equal(at(run, 'answer').noteId, 'note-1');
    assert.deepEqual(kept, [
      {
        schema: 1,
        anchor: OKUL,
        question: 'Why?',
        blocks: [{ kind: 'model', text: 'One.\nTwo.', mark: markOf(SONNET) }],
        sources: [],
        talk: null,
      },
    ]);
  });

  it('keeps the rule cards that the model was told about', async () => {
    const sources = [{ unitId: 'tr.a1.02' }, { unitId: 'tr.a1.05' }];
    const { run, kept } = start({ answers: [fails({ state: 'ok', value: 'One.', mark: markOf(SONNET), sources })] });
    await run.ask('Why?');
    await run.keep(at(run, 'answer').id);
    assert.deepEqual(kept[0]?.sources, sources);
  });

  it('says so when the store cannot write, and can be tried again', async () => {
    const { run, now } = start({ answers: [says('One.')] });
    await run.ask('Why?');
    const { id } = at(run, 'answer');
    now.isStoreBroken = true;
    await assert.rejects(run.keep(id));
    now.isStoreBroken = false;
    await run.keep(id);
    assert.equal(at(run, 'answer').noteId, 'note-1');
  });

  it('never keeps what the learner typed in an exercise', async () => {
    const miss: AskAnchor = {
      kind: 'miss',
      lang: 'de',
      itemKey: 'i',
      exerciseId: 'e',
      typed: 'in der Küche',
      right: 'in die Küche',
      errorTag: 'case',
    };
    const { run, kept } = start({ answers: [says('One.')] }, miss);
    await run.ask(null);
    await run.keep(at(run, 'answer').id);
    assert.doesNotMatch(JSON.stringify(kept), /in der Küche|case/);
    assert.match(JSON.stringify(kept), /in die Küche/);
  });

  it('takes a wrong answer off the page and can bring it back', async () => {
    const { run } = start({ answers: [says('One.')] });
    await run.ask('Why?');
    const undo = run.drop();
    at(run, 'closed');
    undo();
    assert.deepEqual(at(run, 'answer').sentences, ['One.']);
  });
});

const texts = (run: AskRun): string[] => run.read().before.map(({ sentences }) => sentences.join(' '));

describe('a question that goes on from an answer', () => {
  it('leaves the answer above the field, and tells the model what was said', async () => {
    const { run, told } = start({ answers: [says('One.', 'Two.'), says('Three.')] });
    await run.ask(null);
    await run.more();
    at(run, 'field');
    assert.deepEqual(texts(run), ['One. Two.']);
    await run.ask('And then?');
    assert.deepEqual(told, [[], [{ question: null, answer: 'One. Two.' }]]);
    assert.deepEqual([texts(run), at(run, 'answer').sentences], [['One. Two.'], ['Three.']]);
  });

  it('keeps no more than the two answers that are sent', async () => {
    const { run, told } = start({ answers: [says('1'), says('2'), says('3'), says('4')] });
    for (const question of ['a', 'b', 'c', 'd']) {
      await run.ask(question);
      await run.more();
    }
    assert.deepEqual(
      told.at(-1)?.map(({ answer }) => answer),
      ['2', '3'],
    );
    assert.deepEqual(texts(run), ['3', '4']);
  });

  it('never carries an answer to a place where it was not written', async () => {
    const onDevice = fails({ state: 'ok', value: 'Private.', mark: markOf(GEMMA) });
    const { run, now, told } = start({ model: GEMMA, answers: [onDevice, says('One.'), says('Two.')] });
    await run.ask('Why?');
    await run.more();
    now.model = SONNET;
    await run.modelsChanged();
    await run.ask('And then?');
    assert.deepEqual(told.at(-1), []);
    // The same provider passes the words on to another maker now.
    now.model = { ...SONNET, maker: 'Google' };
    await run.more();
    await run.ask('And now?');
    assert.deepEqual(told.at(-1), []);
    assert.deepEqual(texts(run), ['Private.', 'One.']);
  });

  it('goes back to the answer when the field is closed or the next answer was not right', async () => {
    const { run } = start({ answers: [says('One.'), says('Two.')] });
    await run.ask('Why?');
    await run.more();
    run.close();
    assert.deepEqual([at(run, 'answer').sentences, texts(run)], [['One.'], []]);
    await run.more();
    await run.ask('And then?');
    const undo = run.drop();
    assert.deepEqual(at(run, 'answer').sentences, ['One.']);
    undo();
    assert.deepEqual([at(run, 'answer').sentences, texts(run)], [['Two.'], ['One.']]);
  });

  it('can still keep the answer above the field, also when the note is written late', async () => {
    const { run, kept } = start({ answers: [says('One.'), says('Two.')] });
    await run.ask('Why?');
    const { id } = at(run, 'answer');
    await Promise.all([run.keep(id), run.more()]);
    assert.deepEqual(
      run.read().before.map(({ noteId }) => noteId),
      ['note-1'],
    );
    await run.ask('And then?');
    await run.keep(at(run, 'answer').id);
    assert.deepEqual(
      kept.map(({ question }) => question),
      ['Why?', 'And then?'],
    );
  });

  it('knows the rule cards that the model was told about', async () => {
    const sources = [{ unitId: 'tr.a1.03' }];
    const { run } = start({ answers: [fails({ state: 'ok', value: 'One.', mark: markOf(SONNET), sources })] });
    await run.ask('Why?');
    assert.deepEqual(at(run, 'answer').unitIds, ['tr.a1.03']);
  });
});
