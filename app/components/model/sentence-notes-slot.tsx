import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import type { SentenceNote } from '#app/lib/ai/contracts';
import type { Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { useAbortable } from './hooks';
import { keptRow, loadExamples, MAX_EXPLAINED, type Examples } from './sentence-notes-run';
import { ExplainButton, NotesBox, NotesProblem, type NotesFailure } from './sentence-notes-view';
import { useModelServices } from './services';

export interface SentenceNotesSlotProps {
  sentence: string;
  lang: Lang;
  translation: string;
  translationLang: Lang;
  /** The page entry the sentence belongs to, so a kept note can point back to it. */
  entryId: string;
}

const ROW_MS = 420;

type Run =
  | { phase: 'idle' }
  | { phase: 'reading' }
  | { phase: 'gone' }
  | { phase: 'failed'; failure: NotesFailure }
  | {
      phase: 'shown';
      parts: SentenceNote[];
      modelId: string;
      unread: boolean;
      examples: Examples | null;
      isComplete: boolean;
    };

/** One more row every moment, or all of them at once for a reader who wants no motion. */
function useRevealed(total: number): number {
  const [count, setCount] = useState(1);
  useEffect(() => {
    if (count >= total) return;
    const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => setCount(isStill ? total : count + 1), isStill ? 0 : ROW_MS);
    return () => clearTimeout(timer);
  }, [count, total]);
  return Math.min(count, total);
}

function SentenceNotes(props: SentenceNotesSlotProps & { openedUnread: boolean }) {
  const { sentence, lang, translation, translationLang, entryId, openedUnread } = props;
  const { getExplainSentence, getMoreExamples, readConcepts } = useModelServices();
  const { rows } = useStore();
  const { t } = useTranslation('explain');
  const nextSignal = useAbortable();
  const [run, setRun] = useState<Run>({ phase: 'idle' });
  const [isKept, setKept] = useState(false);
  const revealed = useRevealed(run.phase === 'shown' ? run.parts.length : 0);

  async function read(signal: AbortSignal): Promise<void> {
    const answer = await getExplainSentence().parts({ sentence, lang, translation, translationLang, signal });
    if (signal.aborted) return;
    if (answer.state === 'absent') return setRun({ phase: 'gone' });
    if (answer.state !== 'ok') return setRun({ phase: 'failed', failure: answer.state });
    const shown = { phase: 'shown', parts: answer.value, modelId: answer.modelId, unread: answer.unread } as const;
    setRun({ ...shown, examples: null, isComplete: false });
    // The parts are on the screen, so examples that fail take nothing away.
    const examples = await loadExamples(
      { more: getMoreExamples(), readConcepts },
      { sentence, lang, translationLang, signal },
    ).catch((cause: Error) => {
      if (!signal.aborted) reportError(cause, { operation: 'more-examples' });
      return null;
    });
    if (!signal.aborted) setRun({ ...shown, examples, isComplete: true });
  }

  function explain(): void {
    const signal = nextSignal();
    setRun({ phase: 'reading' });
    read(signal).catch((cause: Error) => {
      if (signal.aborted) return;
      reportError(cause, { operation: 'explain-sentence' });
      setRun({ phase: 'failed', failure: 'stopped' });
    });
  }

  function hide(): void {
    nextSignal();
    setRun({ phase: 'gone' });
    toast.success(t('hiddenToast'));
  }

  function keep(parts: SentenceNote[], modelId: string, examples: Examples | null): void {
    const row = keptRow({
      id: crypto.randomUUID(),
      at: Date.now(),
      entryId,
      sentence,
      lang,
      translation,
      translationLang,
      modelId,
      parts,
      examples,
    });
    setKept(true);
    rows.documents.put(row).catch((cause: Error) => {
      setKept(false);
      reportError(cause, { operation: 'keep-sentence-notes' });
      toast.error(t('settings:writeFailed'));
    });
  }

  if (run.phase === 'gone') return null;
  if (run.phase === 'idle') return <ExplainButton onExplain={explain} />;
  if (run.phase === 'failed') return <NotesProblem failure={run.failure} onRetry={explain} />;
  if (run.phase === 'reading') {
    return (
      <NotesBox
        lang={lang}
        translationLang={translationLang}
        unread={openedUnread}
        parts={[]}
        examples={null}
        isWriting
        isKept={false}
        onKeep={() => {}}
        onHide={hide}
      />
    );
  }
  const isAllShown = revealed >= run.parts.length;
  return (
    <NotesBox
      lang={lang}
      translationLang={translationLang}
      unread={openedUnread || run.unread || (run.examples?.unread ?? false)}
      parts={run.parts.slice(0, revealed)}
      examples={isAllShown ? run.examples : null}
      isWriting={!run.isComplete || !isAllShown}
      isKept={isKept}
      onKeep={() => keep(run.parts, run.modelId, run.examples)}
      onHide={hide}
    />
  );
}

function OpenSentenceNotes(props: SentenceNotesSlotProps) {
  const { lang, translationLang } = props;
  const { getExplainSentence } = useModelServices();
  const [open, setOpen] = useState<{ unread: boolean } | null>(null);

  useEffect(() => {
    let isCurrent = true;
    getExplainSentence()
      .open({ lang, translationLang })
      .then((answer) => isCurrent && setOpen(answer))
      .catch((cause: Error) => reportError(cause, { operation: 'explain-open' }));
    return () => {
      isCurrent = false;
    };
  }, [getExplainSentence, lang, translationLang]);

  return open === null ? null : <SentenceNotes {...props} openedUnread={open.unread} />;
}

/** "Explain this sentence": matched parts and new examples. */
export function SentenceNotesSlot(props: SentenceNotesSlotProps) {
  if (props.sentence.length > MAX_EXPLAINED) return null;
  return <OpenSentenceNotes key={JSON.stringify([props.entryId, props.sentence, props.translation])} {...props} />;
}
