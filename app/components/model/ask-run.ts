/**
 * One question to the tutor, from the tap to the answer. No React and no DOM, so a test can walk every way it can end.
 *
 * THE WORDS GO ONLY WHERE THE SCREEN SAID. The field names the place. When the model behind it was changed since, in
 * another tab, the question goes back into the field under the new place, and nothing is sent.
 *
 * A QUESTION IS NEVER LOST. It waits while there is no model and is asked by itself when one is there.
 *
 * "ASK SOMETHING ELSE" GOES ON. The last two answers stay above the field, and they are what the model is told of the
 * questions before. An answer goes only to the place that it came from.
 */
import type { TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { ModelMark, Tutor, TutorAnchor, TutorModel, TutorNoteBody, TutorNotes } from '#app/lib/ai/tutor/contracts';
import type { ShownProblem } from './ask-problem';
import type { ModelArrival } from './tutor-services';
import { isWritten, type WrittenBlock } from './written-voice';

export type AskAnchor = Exclude<TutorAnchor, { kind: 'scene' | 'free' }>;

/** null: the standing question of the place. */
type Question = string | null;

/** One question with its answer. */
export interface Exchange {
  id: number;
  question: Question;
  mark: ModelMark;
  sentences: readonly string[];
  /** The rule cards that the model was told about. */
  unitIds: readonly string[];
  /** Once it is kept. */
  noteId: string | null;
}

export type AskStep =
  | { step: 'closed' }
  | { step: 'field'; model: TutorModel; draft: string }
  /** No model. The written voice answers alone. */
  | { step: 'none'; written: readonly WrittenBlock[] }
  /** The question waits for a model. */
  | { step: 'held'; question: Question }
  | { step: 'writing'; question: Question; model: TutorModel; sentences: readonly string[] }
  | ({ step: 'answer' } & Exchange)
  /** No answer passed the guards. */
  | { step: 'refused'; question: Question; written: readonly WrittenBlock[] }
  | { step: 'problem'; question: Question; model: TutorModel; problem: ShownProblem };

/** 'before': the answers that the learner went on from, the oldest first. */
export type AskState = AskStep & { before: readonly Exchange[] };

export interface AskRunDeps {
  anchor: AskAnchor;
  tutor: Tutor;
  notes: TutorNotes;
  arrival: Pick<ModelArrival, 'read'>;
  /** A mistake of ours. The learner sees the sentence about a model that stopped. */
  onFault: (cause: unknown) => void;
}

export interface AskRun {
  readonly anchor: AskAnchor;
  /** The same object until something changes, for useSyncExternalStore. */
  read: () => AskState;
  subscribe: (listener: () => void) => () => void;
  /** The field, or the written voice where there is no model. */
  open: () => Promise<void>;
  /** The field with the words of a learner who comes back from a sign-in. They read where it goes, and send it. */
  resume: (words: string) => Promise<void>;
  /** Back to the answer that the learner went on from. Without one the box closes. */
  close: () => void;
  write: (draft: string) => void;
  ask: (question: Question) => Promise<void>;
  /** The same question once more, after a problem. */
  again: () => Promise<void>;
  /** The sentences that stand there stay. Without one the question goes back into the field. */
  stop: () => void;
  /** The field again, under the answer. The words of a question that got no answer stand in it. */
  more: () => Promise<void>;
  /** Writes the note, for an answer on the screen. It rejects when the store does. */
  keep: (id: number) => Promise<void>;
  /** "Not right": takes the answer off the page and gives the way back. */
  drop: () => () => void;
  /** Models were connected, chosen or removed, or the file on its way came to an end. */
  modelsChanged: () => Promise<void>;
  /** The learner left the sheet for the first model, with or without one. */
  sheetClosed: () => Promise<void>;
  /** The screen is gone: nothing more is asked or drawn. */
  end: () => void;
}

const MOVES = {
  word: 'ask-word',
  sentence: 'ask-sentence',
  rule: 'ask-rule',
  miss: 'explain-miss',
  week: 'week-lesson',
} as const satisfies Record<AskAnchor['kind'], TutorMove>;

/** What the tutor does for a question at this place. The numbers of our tests are per move. */
export function moveOf(anchor: AskAnchor): TutorMove {
  return MOVES[anchor.kind];
}

const CLOSED: AskStep = { step: 'closed' };
/** What a follow-up question still needs. The tutor sends no more than this. */
const MOST_BEFORE = 2;

/** What a learner typed in an exercise is never kept. */
function keptAnchor(anchor: AskAnchor): TutorNoteBody['anchor'] {
  if (anchor.kind !== 'miss') return anchor;
  const { kind, lang, itemKey, exerciseId, right } = anchor;
  return { kind, lang, itemKey, exerciseId, right };
}

type Whom = Pick<ModelMark, 'provider' | 'place' | 'name' | 'maker'>;

/** Two models with one sentence about the place. The field names no model, so another one there is no news. */
function isSamePlace(a: Whom, b: Whom): boolean {
  return a.provider === b.provider && a.place === b.place && a.name === b.name && a.maker === b.maker;
}

function isSameModel(a: TutorModel, b: TutorModel | null): boolean {
  return a.ref.connectionId === b?.ref.connectionId && a.ref.model === b.ref.model;
}

const letters = (text: string): string => text.replaceAll(/\s+/g, '');

/** The sentences as they stand there, so that nothing moves at the end. The final text wins when it says something else. */
function finalSentences(shown: readonly string[], value: string): readonly string[] {
  if (letters(shown.join('')) === letters(value)) return shown;
  return value.split(/\n+/).filter((part) => part.trim() !== '');
}

export function createAskRun({ anchor, tutor, notes, arrival, onFault }: AskRunDeps): AskRun {
  const listeners = new Set<() => void>();
  let before: readonly Exchange[] = [];
  let state: AskState = { ...CLOSED, before };
  let exchanges = 0;
  /** The words in the field outlive the field. */
  let draft = '';
  let work = new AbortController();
  const keeping = new Set<number>();
  /** The model that turned out to have no connection. It is not asked again by itself, or it would never end. */
  let deaf: TutorModel | null = null;
  /** The learner has just left the sheet, so a question that still has nobody must not open it again. */
  let isAfterSheet = false;

  function show(next: AskStep): void {
    state = { ...next, before };
    for (const listener of listeners) listener();
  }

  /** Ends what is under way. What it still brings is not drawn. */
  function begin(): AbortSignal {
    work.abort();
    work = new AbortController();
    return work.signal;
  }

  async function writtenBlocks(): Promise<readonly WrittenBlock[]> {
    try {
      return (await tutor.written(anchor)).filter(isWritten);
    } catch (cause) {
      onFault(cause);
      return [];
    }
  }

  function showField(model: TutorModel, words: string): void {
    draft = words;
    show({ step: 'field', model, draft });
  }

  async function open(): Promise<void> {
    const signal = begin();
    const [model, written] = await Promise.all([tutor.model(), writtenBlocks()]);
    if (signal.aborted) return;
    if (model === null) return show({ step: 'none', written });
    showField(model, draft);
  }

  async function resume(words: string): Promise<void> {
    draft = words;
    await open();
  }

  function showAnswer(answer: Omit<Exchange, 'id' | 'noteId'>): void {
    draft = '';
    exchanges += 1;
    show({ step: 'answer', ...answer, id: exchanges, noteId: null });
  }

  async function finish(signal: AbortSignal, question: Question, model: TutorModel): Promise<void> {
    let shown: readonly string[] = [];
    const onSentence = (text: string): void => {
      if (signal.aborted) return;
      shown = [...shown, text];
      show({ step: 'writing', question, model, sentences: shown });
    };
    const told = before
      .filter(({ mark }) => isSamePlace(mark, model))
      .map((earlier) => ({ question: earlier.question, answer: earlier.sentences.join(' ') }));
    const answer = await tutor.ask(anchor, { question, before: told, onSentence, signal });
    if (signal.aborted) return;
    switch (answer.state) {
      case 'ok': {
        const unitIds = (answer.sources ?? []).map(({ unitId }) => unitId);
        return showAnswer({ question, mark: answer.mark, sentences: finalSentences(shown, answer.value), unitIds });
      }
      case 'no-model':
        return showProblem(question, model, 'not-connected');
      case 'problem':
        return showProblem(question, model, answer.problem);
      case 'refused':
      case 'not-offered': {
        const written = await writtenBlocks();
        if (!signal.aborted) show({ step: 'refused', question, written });
      }
    }
  }

  function showProblem(
    question: Question,
    model: TutorModel,
    problem: ShownProblem | 'not-connected' | 'stopped',
  ): void {
    const isComing = problem === 'not-installed' && arrival.read() !== null;
    if (problem === 'not-connected') {
      deaf = model;
      if (isAfterSheet && arrival.read() === null) return close();
    }
    if (problem === 'not-connected' || isComing) return show({ step: 'held', question });
    show({ step: 'problem', question, model, problem: problem === 'stopped' ? 'failed' : problem });
  }

  async function ask(question: Question): Promise<void> {
    const promised = state.step === 'field' ? state.model : null;
    const signal = begin();
    if (question !== null) draft = question;
    if (promised !== null) show({ step: 'writing', question, model: promised, sentences: [] });
    let model = promised;
    try {
      const now = await tutor.model();
      if (signal.aborted) return;
      if (now === null) return show({ step: 'held', question });
      if (promised !== null && !isSamePlace(promised, now)) return showField(now, question ?? '');
      model = now;
      if (promised === null) show({ step: 'writing', question, model, sentences: [] });
      await finish(signal, question, model);
    } catch (cause) {
      if (signal.aborted) return;
      onFault(cause);
      if (model === null) return close();
      show({ step: 'problem', question, model, problem: 'failed' });
    }
  }

  function stop(): void {
    if (state.step !== 'writing') return;
    begin();
    const { question, model, sentences } = state;
    if (sentences.length === 0) {
      if (question === null) return close();
      return showField(model, question);
    }
    const { label, name, maker, provider, place, family, cls } = model;
    const { standing } = tutor.infoOf({ family, cls, move: moveOf(anchor), lang: anchor.lang });
    const mark = { model: label, name, maker, provider, place, family, cls, standing };
    showAnswer({ question, mark, sentences, unitIds: [] });
  }

  async function more(): Promise<void> {
    if (state.step === 'answer') {
      const { step: _step, before: earlier, ...exchange } = state;
      before = [...earlier, exchange].slice(-MOST_BEFORE);
    }
    await open();
  }

  function exchangeOf(id: number): Exchange | undefined {
    const here = state.step === 'answer' && state.id === id ? state : undefined;
    return here ?? before.find((earlier) => earlier.id === id);
  }

  /** The learner may have gone on while the note was written, so it is looked for where it stands by then. */
  function markKept(id: number, noteId: string): void {
    before = before.map((earlier) => (earlier.id === id ? { ...earlier, noteId } : earlier));
    show(state.step === 'answer' && state.id === id ? { ...state, noteId } : state);
  }

  async function keep(id: number): Promise<void> {
    const kept = exchangeOf(id);
    if (kept === undefined || kept.noteId !== null || keeping.has(id)) return;
    keeping.add(id);
    try {
      const { id: noteId } = await notes.keep({
        schema: 1,
        anchor: keptAnchor(anchor),
        question: kept.question,
        blocks: [{ kind: 'model', text: kept.sentences.join('\n'), mark: kept.mark }],
        sources: kept.unitIds.map((unitId) => ({ unitId })),
        talk: null,
      });
      markKept(id, noteId);
    } finally {
      keeping.delete(id);
    }
  }

  function drop(): () => void {
    const dropped = state;
    close();
    return () => {
      begin();
      before = dropped.before;
      show(dropped);
    };
  }

  async function modelsChanged(): Promise<void> {
    const seen = state;
    if (seen.step === 'field') {
      const now = await tutor.model();
      if (state.step !== 'field') return;
      if (now === null) return open();
      return show({ ...state, model: now });
    }
    if (seen.step === 'none') {
      if ((await tutor.model()) !== null && state === seen) await open();
      return;
    }
    if (seen.step !== 'held' || arrival.read() !== null) return;
    const now = await tutor.model();
    if (now === null || state !== seen || isSameModel(now, deaf)) return;
    await ask(seen.question);
  }

  async function sheetClosed(): Promise<void> {
    // The learner may have repaired the connection there, so the same model is worth one more question.
    deaf = null;
    isAfterSheet = true;
    try {
      await modelsChanged();
    } finally {
      isAfterSheet = false;
    }
    // Nobody was chosen and nothing is on its way. The words wait in the field for the next time.
    if (state.step === 'held' && arrival.read() === null) close();
  }

  function close(): void {
    begin();
    const last = before.at(-1);
    before = before.slice(0, -1);
    show(last === undefined ? CLOSED : { step: 'answer', ...last });
  }

  return {
    anchor,
    read: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open,
    resume,
    close,
    write: (words) => {
      if (state.step !== 'field') return;
      showField(state.model, words);
    },
    ask,
    again: async () => {
      if (state.step === 'problem') await ask(state.question);
    },
    stop,
    more,
    keep,
    drop,
    modelsChanged,
    sheetClosed,
    end: () => work.abort(),
  };
}
