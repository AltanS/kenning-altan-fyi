/**
 * One lookup, from the tap to the answer. No React and no DOM, so a test can walk every way it can end.
 *
 * ONLY A TAP DOWNLOADS. `submit` runs inside the tap and calls `prepare` before anything is awaited, because
 * the browser's own engine starts a download only then. And it does so only when the reader could see the
 * cost: `shown` is the engine status on the screen. With another status the run stops and shows the cost first.
 */
import type {
  EngineOffer,
  EngineReason,
  EngineStatus,
  TranslationEngineId,
  TranslationResult,
  Translator,
} from '#app/lib/ai/contracts';
import { EngineError } from '#app/lib/ai/translate/engine-error';
import type { LookUpWord, PhraseText, WordAnswer } from '#app/lib/dictionary/contracts';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import { wantsTap, type GetOutcome } from '#app/lib/page/get-pair';
import { learnerWord, listMeanings, type LearnerWord } from '#app/lib/page/learner-word';
import { studiedSide } from '#app/lib/page/pair';
import {
  improveSentence,
  learnWord,
  recordSentence,
  recordWordEntry,
  takesLookups,
  type GivenSentence,
} from '#app/lib/page/record';
import { addressesPerson } from '#app/lib/page/register';
import { MAX_CHARS, startsDownload, type PageRequest } from '#app/lib/page/request';
import type { EntryRow, Store } from '#app/lib/store/ports';
import type { Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';

export type StopReason = EngineReason | 'offline' | 'unsupported' | 'engine';

export interface SentenceAnswer {
  text: string;
  /** The English step, null for an engine that knows the pair. */
  pivot: string | null;
  isWeak: boolean;
  isRegisterUnknown: boolean;
  engine: TranslationEngineId | null;
  /** The texts of the phrasebook, the informal one first. null when an engine answered. */
  written: readonly PhraseText[] | null;
}

/** The button beside an answer that leads to a better one. */
export interface BetterAnswer {
  offer: EngineOffer;
  /** 0 to 1 from the tap until the better answer stands there, else null. */
  progress: number | null;
  /** What the last tap came to. */
  outcome: GetOutcome | null;
}

export type RunState =
  | { step: 'idle' }
  | { step: 'too-long' }
  /** Not one of the four languages. Nothing was translated and nothing was kept. */
  | { step: 'unknown-language' }
  | { step: 'working'; request: PageRequest }
  /** The engine is not here, and the reader did not see the cost yet. It stands above the button now. */
  | { step: 'needs-tap'; request: PageRequest }
  | { step: 'getting'; request: PageRequest; progress: number; bytes: number | null; isElsewhere: boolean }
  | { step: 'stopped'; request: PageRequest; reason: StopReason; progress: number; bytes: number | null }
  | { step: 'sentence'; request: PageRequest; answer: SentenceAnswer; entryId: string; better: BetterAnswer | null }
  | {
      step: 'word';
      request: PageRequest;
      answer: WordAnswer;
      /** The word list that gave the answer. */
      lexicon: Lexicon | null;
      word: LearnerWord | null;
      entryId: string;
    };

export interface RunDeps {
  store: Store;
  translator: Translator;
  lookUp: LookUpWord;
  lexicon: () => Promise<Lexicon | null>;
  ui: Lang;
  now: () => number;
  isOnline: () => boolean;
  wait: (ms: number) => Promise<void>;
}

export interface TranslateRun {
  state: () => RunState;
  subscribe: (listener: () => void) => () => void;
  /** Call it inside the tap. `shown` is the engine status the reader sees. */
  submit: (request: PageRequest, shown: EngineStatus | null) => void;
  /** An address with a text in it was opened. An answer the page still has is shown again and is no new lookup. */
  open: (request: PageRequest) => void;
  /** Gets the better translation that the answer offers. Call it inside the tap. The answer stays until then. */
  improve: () => void;
  /** Stops what runs. The text in the box stays. */
  cancel: () => void;
}

/** While another tab loads the same pack, this one looks again after this time. */
const LOOK_AGAIN_MS = 1000;

const IDLE: RunState = { step: 'idle' };

function fromEntry(entry: EntryRow, text: string): SentenceAnswer {
  const pivot = entry.pivot ?? null;
  const engine = entry.answeredBy === 'list' || entry.answeredBy === 'device' ? null : (entry.answeredBy ?? null);
  return {
    text,
    pivot,
    isWeak: false,
    isRegisterUnknown: pivot !== null && addressesPerson(pivot),
    engine,
    written: null,
  };
}

function fromResult(result: TranslationResult): SentenceAnswer {
  return {
    text: result.text,
    pivot: result.pivot?.text ?? null,
    isWeak: result.weak,
    isRegisterUnknown: result.registerUnknown,
    engine: result.engine,
    written: null,
  };
}

export function createTranslateRun(deps: RunDeps): TranslateRun {
  const { store, translator, lookUp, lexicon, ui, now, isOnline, wait } = deps;
  const listeners = new Set<() => void>();
  let current: RunState = IDLE;
  let running = new AbortController();

  function show(next: RunState): void {
    current = next;
    for (const listener of listeners) listener();
  }

  /** Every run has its own signal. A run that was replaced must not draw over the new one. */
  function begin(): AbortSignal {
    running.abort();
    running = new AbortController();
    return running.signal;
  }

  function showIf(signal: AbortSignal, next: RunState): void {
    if (!signal.aborted) show(next);
  }

  async function studiedOf({ from, to }: PageRequest): Promise<Lang> {
    const me = await store.rows.profile.get('me');
    return studiedSide({ from, to }, { active: me?.kind === 'person' ? me.activeLang : null, ui });
  }

  async function answerWord(request: PageRequest, signal: AbortSignal, known: EntryRow | null): Promise<void> {
    const { text, from, to } = request;
    const [answer, list, studied] = await Promise.all([
      lookUp({ surface: text, lang: from, into: to }),
      lexicon(),
      studiedOf(request),
    ]);
    if (signal.aborted) return;
    if (answer.layers.length === 0) {
      showIf(signal, { step: 'stopped', request, reason: 'engine', progress: 0, bytes: null });
      return;
    }
    const picked = known === null ? null : await pickedBefore(answer, studied);
    const word = learnerWord({ answer, studied, conceptId: picked, lexicon: list });
    const entry = known ?? (await recordWordEntry(store, request, answer, now()));
    if (known === null && word !== null && (await takesLookups(store))) {
      await learnWord(store, { word, source: 'looked-up', entryId: entry.id, context: null, now: now() });
    }
    showIf(signal, { step: 'word', request, answer, lexicon: list, word, entryId: entry.id });
  }

  /** The meaning the reader chose when they looked this word up. */
  async function pickedBefore(answer: WordAnswer, studied: Lang): Promise<string | null> {
    const concepts = new Set(listMeanings(answer).map((meaning) => meaning.conceptId));
    const rows = await store.rows.items.where('lang', studied);
    return rows.find((row) => row.conceptId !== null && concepts.has(row.conceptId))?.conceptId ?? null;
  }

  async function answerSentence(request: PageRequest, signal: AbortSignal): Promise<void> {
    showIf(signal, { step: 'working', request });
    const { text, from, to } = request;
    const result = await translator.translate({ text, from, to, signal });
    if (signal.aborted) return;
    const entry = await recordSentence(store, request, result, now());
    const better = result.offer === undefined ? null : { offer: result.offer, progress: null, outcome: null };
    showIf(signal, { step: 'sentence', request, answer: fromResult(result), entryId: entry.id, better });
  }

  /** A sentence of the phrasebook. No engine is asked, and an older answer of an engine gives way to it. */
  async function answerWritten(
    request: PageRequest,
    signal: AbortSignal,
    { written, known }: { written: readonly PhraseText[]; known: EntryRow | null },
  ): Promise<void> {
    const text = written[0]?.text ?? '';
    const given: GivenSentence = { text, engine: 'list', pivot: null };
    const entry = known ?? (await recordSentence(store, request, given, now()));
    if (entry.translation !== text) await improveSentence(store, entry.id, given);
    const answer = { text, pivot: null, isWeak: false, isRegisterUnknown: false, engine: null, written };
    showIf(signal, { step: 'sentence', request, answer, entryId: entry.id, better: null });
  }

  function answerIt(request: PageRequest, signal: AbortSignal): Promise<void> {
    if (request.written !== null) return answerWritten(request, signal, { written: request.written, known: null });
    return request.kind === 'word' ? answerWord(request, signal, null) : answerSentence(request, signal);
  }

  /** What a download that ended badly leaves behind. An error without a reason of its own leaves it in the status. */
  async function reasonAfterFailure({ from, to }: PageRequest): Promise<StopReason> {
    const after = await translator.status(from, to);
    // The files are all here, so the download did not stop: the engine did not start.
    if (after.state === 'ready') return 'engine';
    if (after.reason !== undefined) return after.reason;
    return isOnline() ? 'network' : 'offline';
  }

  async function get(
    request: PageRequest,
    signal: AbortSignal,
    { preparing, bytes }: { preparing: Promise<void>; bytes: number | null },
  ): Promise<boolean> {
    try {
      await preparing;
      return !signal.aborted;
    } catch (cause) {
      if (signal.aborted) return false;
      const reason = cause instanceof EngineError ? cause.reason : await reasonAfterFailure(request);
      if (reason === 'needs-tap') {
        // The browser wants a tap of its own before its download. The note asks for it.
        showIf(signal, { step: 'needs-tap', request });
        return false;
      }
      reportError(cause, { operation: 'prepare-translation' });
      const progress = current.step === 'getting' ? current.progress : 0;
      showIf(signal, { step: 'stopped', request, reason, progress, bytes });
      return false;
    }
  }

  /** True when the engine is ready. Else the screen shows what is missing. */
  async function isReady(request: PageRequest, signal: AbortSignal): Promise<boolean> {
    const status = await translator.status(request.from, request.to);
    if (signal.aborted) return false;
    if (status.state === 'ready') return true;
    if (status.state === 'downloading') {
      showIf(signal, {
        step: 'getting',
        request,
        progress: status.progress ?? 0,
        bytes: status.bytes ?? null,
        isElsewhere: status.reason === 'other-tab',
      });
      await wait(LOOK_AGAIN_MS);
      return signal.aborted ? false : isReady(request, signal);
    }
    if (status.state === 'needs-download') {
      showIf(
        signal,
        isOnline() ?
          { step: 'needs-tap', request }
        : { step: 'stopped', request, reason: 'offline', progress: 0, bytes: status.bytes ?? null },
      );
      return false;
    }
    const reason = status.state === 'unavailable' ? 'unsupported' : (status.reason ?? 'engine');
    showIf(signal, { step: 'stopped', request, reason, progress: status.progress ?? 0, bytes: status.bytes ?? null });
    return false;
  }

  /** Reports what nobody foresaw, and says that the text is still there. */
  function carry(request: PageRequest, signal: AbortSignal, work: () => Promise<void>): void {
    const run = async (): Promise<void> => {
      try {
        await work();
      } catch (cause) {
        if (signal.aborted) return;
        reportError(cause, { operation: 'translate' });
        const reason = cause instanceof EngineError ? cause.reason : 'engine';
        showIf(signal, { step: 'stopped', request, reason, progress: 0, bytes: null });
      }
    };
    void run();
  }

  /** True when the request ends here, before anything is asked, downloaded or written. */
  function isRefused(request: PageRequest): boolean {
    const isTooLong = request.text.length > MAX_CHARS;
    if (!isTooLong && request.isUnknownLanguage !== true) return false;
    show({ step: isTooLong ? 'too-long' : 'unknown-language' });
    return true;
  }

  function submit(request: PageRequest, shown: EngineStatus | null): void {
    const signal = begin();
    if (isRefused(request)) return;
    if (!startsDownload(shown, request)) {
      show({ step: 'working', request });
      carry(request, signal, async () => {
        if (!request.needsEngine || (await isReady(request, signal))) await answerIt(request, signal);
      });
      return;
    }
    const bytes = shown?.bytes ?? null;
    if (!isOnline()) {
      show({ step: 'stopped', request, reason: 'offline', progress: 0, bytes });
      return;
    }
    // Shown first: a download that goes on from 40 percent can say so at once.
    show({ step: 'getting', request, progress: 0, bytes, isElsewhere: false });
    // Still inside the tap: nothing may be awaited before this call.
    const preparing = translator.prepare(request.from, request.to, {
      signal,
      onProgress: (progress) => showIf(signal, { step: 'getting', request, progress, bytes, isElsewhere: false }),
    });
    carry(request, signal, async () => {
      if (await get(request, signal, { preparing, bytes })) await answerIt(request, signal);
    });
  }

  function improve(): void {
    const shown = current;
    if (shown.step !== 'sentence' || shown.better === null || shown.better.progress !== null) return;
    const { request, entryId } = shown;
    const { offer } = shown.better;
    const signal = begin();
    const showBetter = (progress: number | null, outcome: BetterAnswer['outcome']): void =>
      showIf(signal, { ...shown, better: { offer, progress, outcome } });
    if (offer.needs === 'download' && !isOnline()) {
      showBetter(null, 'offline');
      return;
    }
    showBetter(0, null);
    // Still inside the tap: nothing may be awaited before this call.
    const preparing = translator.prepare(request.from, request.to, {
      signal,
      onProgress: (progress) => showBetter(progress, null),
    });
    const finish = async (): Promise<void> => {
      await preparing;
      const { text, from, to } = request;
      const result = await translator.translate({ text, from, to, signal });
      if (signal.aborted) return;
      if (result.offer !== undefined) {
        // The same engine answered again. A browser can want more than one tap before its own is there.
        showIf(signal, { ...shown, better: { offer: result.offer, progress: null, outcome: 'tap-again' } });
        return;
      }
      await improveSentence(store, entryId, result);
      showIf(signal, { ...shown, answer: fromResult(result), better: null });
    };
    const run = async (): Promise<void> => {
      try {
        await finish();
      } catch (cause) {
        if (signal.aborted) return;
        const isTapMissing = wantsTap(cause);
        if (!isTapMissing) reportError(cause, { operation: 'better-translation' });
        showBetter(null, isTapMissing ? 'tap-again' : 'failed');
      }
    };
    void run();
  }

  function open(request: PageRequest): void {
    const signal = begin();
    if (isRefused(request)) return;
    show({ step: 'working', request });
    carry(request, signal, async () => {
      const known = await storedEntry(request);
      if (signal.aborted) return;
      if (request.written !== null) {
        await answerWritten(request, signal, { written: request.written, known });
        return;
      }
      if (known !== null && request.kind === 'word') {
        await answerWord(request, signal, known);
        return;
      }
      if (known !== null && known.translation !== null) {
        showIf(signal, {
          step: 'sentence',
          request,
          answer: fromEntry(known, known.translation),
          entryId: known.id,
          better: null,
        });
        return;
      }
      if (!request.needsEngine || (await isReady(request, signal))) await answerIt(request, signal);
    });
  }

  async function storedEntry({ text, from, to }: PageRequest): Promise<EntryRow | null> {
    const rows = await store.rows.history.list();
    const same = rows.filter((row) => row.query === text && row.from === from && row.to === to);
    return same.toSorted((a, b) => b.at - a.at)[0] ?? null;
  }

  return {
    state: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    submit,
    open,
    improve,
    cancel() {
      begin();
      show(IDLE);
    },
  };
}
