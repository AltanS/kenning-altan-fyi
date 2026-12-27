import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useAbortable } from '#app/components/model/hooks';
import { useTutorServices } from '#app/components/model/tutor-services';
import type { TalkLine } from '#app/lib/ai/contracts';
import type { PracticeResult, Suggestion, TutorAnswer, TutorNoteBody, TutorTalk } from '#app/lib/ai/tutor/contracts';
import { reportError } from '#app/lib/report-error';
import type { TalkAnchor } from './use-talk';

/** What came back on "What could I say better?". null: nobody has asked. */
export type Better = TutorAnswer<Suggestion[]> | 'reading' | null;

export interface TalkEndActions {
  better: Better;
  askBetter: () => void;
  /** Takes a problem off the page. */
  closeBetter: () => void;
  /** The note of the talk, once it is kept as it stands now. */
  keptId: string | null;
  keepTalk: () => void;
  /** false: nothing was written, and the learner was told. */
  keepOne: (suggestion: Suggestion) => Promise<boolean>;
  /** null: the same. */
  practise: (suggestion: Suggestion) => Promise<PracticeResult | null>;
}

/** The first line of a talk is the partner's, so its mark says who played them. */
function bodyOf(
  talk: TutorTalk,
  { anchor, suggestions }: { anchor: TalkAnchor; suggestions: Suggestion[] },
): TutorNoteBody {
  const lines: TalkLine[] = [...talk.lines()];
  const blocks = [{ kind: 'model', text: lines[0]?.text ?? talk.opening, mark: talk.mark } as const];
  return { schema: 1, anchor, question: null, blocks, talk: { lines, suggestions } };
}

/** What the learner may do with a talk that is over. Each of these runs from a tap and from nothing else. */
export function useTalkEnd({ talk, anchor }: { talk: TutorTalk | null; anchor: TalkAnchor }): TalkEndActions {
  const { t } = useTranslation('settings');
  const { notes, door } = useTutorServices();
  const [better, setBetter] = useState<Better>(null);
  const [kept, setKept] = useState<{ id: string; hasSuggestions: boolean } | null>(null);
  const nextSignal = useAbortable();
  const suggestions = better instanceof Object && better.state === 'ok' ? better.value : [];

  function sayNotKept(cause: Error, operation: string): void {
    reportError(cause, { operation });
    toast.error(t('writeFailed'));
  }

  async function ask(from: TutorTalk): Promise<void> {
    const signal = nextSignal();
    setBetter('reading');
    try {
      const answer = await from.corrections(signal);
      if (!signal.aborted) setBetter(answer);
    } catch (cause) {
      if (signal.aborted) return;
      reportError(cause, { operation: 'talk-corrections' });
      setBetter({ state: 'problem', problem: 'failed' });
    }
  }

  async function keep(from: TutorTalk): Promise<void> {
    const { id } = await notes.keep(bodyOf(from, { anchor, suggestions }));
    setKept({ id, hasSuggestions: suggestions.length > 0 });
    // The learner kept the talk before there were suggestions. The new note holds both, so the old one goes.
    if (kept !== null) await notes.remove(kept.id);
  }

  return {
    better,
    askBetter: () => {
      if (talk !== null) void ask(talk);
    },
    closeBetter: () => setBetter(null),
    keptId: kept !== null && (kept.hasSuggestions || suggestions.length === 0) ? kept.id : null,
    keepTalk: () => {
      if (talk !== null) keep(talk).catch((cause: Error) => sayNotKept(cause, 'talk-keep'));
    },
    keepOne: async (suggestion) => {
      if (!(better instanceof Object) || better.state !== 'ok') return false;
      const blocks = [{ kind: 'model', text: suggestion.better, mark: better.mark } as const];
      const talkOfOne = { lines: [], suggestions: [suggestion] };
      try {
        await notes.keep({ schema: 1, anchor, question: null, blocks, talk: talkOfOne });
        return true;
      } catch (cause) {
        sayNotKept(cause instanceof Error ? cause : new Error('Keeping a suggestion failed.'), 'suggestion-keep');
        return false;
      }
    },
    practise: async (suggestion) => {
      const consent = { suggestionId: suggestion.id, tappedAt: Date.now() };
      try {
        return await door({ suggestion, lang: anchor.lang, consent });
      } catch (cause) {
        sayNotKept(cause instanceof Error ? cause : new Error('The practice door failed.'), 'suggestion-practise');
        return null;
      }
    },
  };
}
