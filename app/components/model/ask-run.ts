/**
 * One question to the tutor, from the tap to the answer. No React and no DOM, so a test can walk every way it can end.
 *
 * THE WORDS GO ONLY WHERE THE SCREEN SAID. The field names the place. When the model behind it was changed since, in
 * another tab, the question goes back into the field under the new place, and nothing is sent.
 *
 * A QUESTION IS NEVER LOST. It waits while there is no model and is asked by itself when one is there.
 */
import type { TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { ModelMark, Tutor, TutorAnchor, TutorModel, TutorNoteBody, TutorNotes } from '#app/lib/ai/tutor/contracts';
import type { ShownProblem } from './ask-problem';
import type { ModelArrival } from './tutor-services';
import { isWritten, type WrittenBlock } from './written-voice';

export type AskAnchor = Exclude<TutorAnchor, { kind: 'scene' | 'free' }>;

/** null: the standing question of the place. */
type Question = string | null;

export type AskState =
  | { step: 'closed' }
  | { step: 'field'; model: TutorModel; draft: string }
  /** No model. The written voice answers alone. */
  | { step: 'none'; written: readonly WrittenBlock[] }
  /** The question waits for a model. */
  | { step: 'held'; question: Question }
  | { step: 'writing'; question: Question; model: TutorModel; sentences: readonly string[] }
  /** 'noteId' once it is kept. */
  | { step: 'answer'; question: Question; mark: ModelMark; sentences: readonly string[]; noteId: string | null }
  /** No answer passed the guards. */
  | { step: 'refused'; question: Question; written: readonly WrittenBlock[] }
  | { step: 'problem'; question: Question; model: TutorModel; problem: ShownProblem };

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
  close: () => void;
  write: (draft: string) => void;
  ask: (question: Question) => Promise<void>;
  /** The same question once more, after a problem. */
  again: () => Promise<void>;
  /** The sentences that stand there stay. Without one the question goes back into the field. */
  stop: () => void;
  /** The field again. The words of a question that got no answer stand in it. */
  more: () => Promise<void>;
  /** Writes the note. It rejects when the store does. */
  keep: () => Promise<void>;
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

const CLOSED: AskState = { step: 'closed' };

/** What a learner typed in an exercise is never kept. */
function keptAnchor(anchor: AskAnchor): TutorNoteBody['anchor'] {
  if (anchor.kind !== 'miss') return anchor;
  const { kind, lang, itemKey, exerciseId, right } = anchor;
  return { kind, lang, itemKey, exerciseId, right };
}

/** Two models with one sentence about the place. The field names no model, so another one there is no news. */
function isSamePlace(a: TutorModel, b: TutorModel): boolean {
  return a.provider === b.provider && a.place === b.place && a.name === b.name;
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
  let state: AskState = CLOSED;
  /** The words in the field outlive the field. */
  let draft = '';
  let work = new AbortController();
  let isKeeping = false;
  /** The model that turned out to have no connection. It is not asked again by itself, or it would never end. */
  let deaf: TutorModel | null = null;
  /** The learner has just left the sheet, so a question that still has nobody must not open it again. */
  let isAfterSheet = false;

  function show(next: AskState): void {
    state = next;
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

  async function finish(signal: AbortSignal, question: Question, model: TutorModel): Promise<void> {
    let shown: readonly string[] = [];
    const onSentence = (text: string): void => {
      if (signal.aborted) return;
      shown = [...shown, text];
      show({ step: 'writing', question, model, sentences: shown });
    };
    const answer = await tutor.ask(anchor, { question, onSentence, signal });
    if (signal.aborted) return;
    switch (answer.state) {
      case 'ok':
        draft = '';
        return show({
          step: 'answer',
          question,
          mark: answer.mark,
          sentences: finalSentences(shown, answer.value),
          noteId: null,
        });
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
      if (model === null) return show(CLOSED);
      show({ step: 'problem', question, model, problem: 'failed' });
    }
  }

  function stop(): void {
    if (state.step !== 'writing') return;
    begin();
    const { question, model, sentences } = state;
    if (sentences.length === 0) {
      if (question === null) return show(CLOSED);
      return showField(model, question);
    }
    const { label, name, provider, place, family, cls } = model;
    const { standing } = tutor.infoOf({ family, cls, move: moveOf(anchor), lang: anchor.lang });
    draft = '';
    show({
      step: 'answer',
      question,
      mark: { model: label, name, provider, place, family, cls, standing },
      sentences,
      noteId: null,
    });
  }

  async function keep(): Promise<void> {
    const kept = state;
    if (kept.step !== 'answer' || kept.noteId !== null || isKeeping) return;
    isKeeping = true;
    try {
      const { id } = await notes.keep({
        schema: 1,
        anchor: keptAnchor(anchor),
        question: kept.question,
        blocks: [{ kind: 'model', text: kept.sentences.join('\n'), mark: kept.mark }],
        talk: null,
      });
      if (state === kept) show({ ...kept, noteId: id });
    } finally {
      isKeeping = false;
    }
  }

  function drop(): () => void {
    const dropped = state;
    begin();
    show(CLOSED);
    return () => {
      begin();
      show(dropped);
    };
  }

  async function modelsChanged(): Promise<void> {
    const before = state;
    if (before.step === 'field') {
      const now = await tutor.model();
      if (state.step !== 'field') return;
      if (now === null) return open();
      return show({ ...state, model: now });
    }
    if (before.step === 'none') {
      if ((await tutor.model()) !== null && state === before) await open();
      return;
    }
    if (before.step !== 'held' || arrival.read() !== null) return;
    const now = await tutor.model();
    if (now === null || state !== before || isSameModel(now, deaf)) return;
    await ask(before.question);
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
    show(CLOSED);
  }

  return {
    anchor,
    read: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open,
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
    more: open,
    keep,
    drop,
    modelsChanged,
    sheetClosed,
    end: () => work.abort(),
  };
}
