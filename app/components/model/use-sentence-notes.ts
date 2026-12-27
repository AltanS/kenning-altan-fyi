import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { useAbortable } from './hooks';
import {
  conceptsHere,
  keptRow,
  loadExamples,
  partsState,
  type NotesState,
  type SentenceAnchor,
} from './sentence-notes-run';
import { useTutorServices } from './tutor-services';

export interface SentenceNotes {
  state: NotesState;
  /** The id of the note, once the learner kept it. */
  noteId: string | null;
  explain: () => void;
  close: () => void;
  keep: () => void;
  /** "Not right": off the page, with the way back in a toast. */
  drop: () => void;
}

const UNDO_MS = 8000;

/** "Explain this sentence": what belongs together, and then two new sentences. */
export function useSentenceNotes(anchor: SentenceAnchor): SentenceNotes {
  const { tutor } = useTutorServices();
  const { rows } = useStore();
  const { t } = useTranslation(['tutor', 'settings']);
  const nextSignal = useAbortable();
  const [state, setState] = useState<NotesState>({ phase: 'idle' });
  const [noteId, setNoteId] = useState<string | null>(null);

  async function read(signal: AbortSignal): Promise<void> {
    const parts = partsState(await tutor.sentenceParts(anchor, signal));
    if (signal.aborted) return;
    setState(parts);
    if (parts.phase !== 'shown') return;
    // The parts are on the screen, so examples that fail take nothing away.
    const examples = await loadExamples({ tutor, concepts: conceptsHere }, { anchor, signal }).catch((cause: Error) => {
      if (!signal.aborted) reportError(cause, { operation: 'more-examples' });
      return null;
    });
    if (!signal.aborted) setState({ ...parts, examples, isComplete: true });
  }

  return {
    state,
    noteId,
    explain: () => {
      const signal = nextSignal();
      setState({ phase: 'reading' });
      read(signal).catch((cause: Error) => {
        if (signal.aborted) return;
        reportError(cause, { operation: 'sentence-parts' });
        setState({ phase: 'problem', problem: 'failed' });
      });
    },
    close: () => {
      nextSignal();
      setState({ phase: 'idle' });
    },
    keep: () => {
      if (state.phase !== 'shown' || noteId !== null) return;
      const { parts, examples, mark } = state;
      const id = crypto.randomUUID();
      setNoteId(id);
      rows.documents.put(keptRow({ id, at: Date.now(), anchor, mark, parts, examples })).catch((cause: Error) => {
        setNoteId(null);
        reportError(cause, { operation: 'keep-sentence-notes' });
        toast.error(t('settings:writeFailed'));
      });
    },
    drop: () => {
      nextSignal();
      setState({ phase: 'idle' });
      const undo = (): void => setState(state);
      toast.success(t('ask.off'), { duration: UNDO_MS, action: { label: t('ask.undo'), onClick: undo } });
    },
  };
}
