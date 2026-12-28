import { Languages, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { AnswerCard } from '#app/components/page/answer-card';
import { NoteBox } from '#app/components/page/note-box';
import { PackProgress } from '#app/components/page/pack-progress';
import { SentenceCard } from '#app/components/page/sentence-card';
import { StoppedNote } from '#app/components/page/stopped-note';
import { usePairName } from '#app/components/page/use-pair-name';
import { WaitWords } from '#app/components/page/wait-words';
import { WaitingLines } from '#app/components/page/waiting-lines';
import { WordCard } from '#app/components/page/word-card';
import { UnknownLanguageNote } from '#app/components/unknown-language-note';
import { studiedSide } from '#app/lib/page/pair';
import { MAX_CHARS, type PageRequest } from '#app/lib/page/request';
import type { RunState } from '#app/lib/page/translate-run';
import type { Lang } from '#app/lib/lang';

export interface RunViewProps {
  state: RunState;
  ui: Lang;
  /** The language the reader is learning, when they said so. */
  active: Lang | null;
  /** The reader has once tapped a word of a sentence on this device. */
  hasTapped: boolean;
  onAgain: (request: PageRequest) => void;
  onCancel: () => void;
  onImprove: () => void;
}

function NeedsTap({ request }: { request: PageRequest }) {
  const { t } = useTranslation('translate');
  const pair = usePairName(request);
  return (
    <div className="min-w-0">
      <p className="flex gap-3 rounded-2xl border bg-card p-5 text-sm shadow-sm">
        <Languages className="size-5 shrink-0" aria-hidden="true" />
        {t('needsTap', { pair })}
      </p>
      <WaitWords request={request} className="pt-4" />
    </div>
  );
}

/**
 * The place of the answer, one lookup at a time. Each step draws one box, which is the second pane of the desk. An
 * answer draws two more under both panes: the note of a tapped word, and what else can be asked about it.
 */
export function RunView({ state, ui, active, hasTapped, onAgain, onCancel, onImprove }: RunViewProps) {
  const { t, i18n } = useTranslation(['translate', 'states']);
  switch (state.step) {
    case 'idle':
      return null;
    case 'too-long':
      return (
        <NoteBox
          icon={TriangleAlert}
          title={t('states:tooLongTitle', { max: new Intl.NumberFormat(i18n.language).format(MAX_CHARS) })}
          body={t('states:tooLongBody')}
          isWarning
        />
      );
    case 'working':
      return (
        <AnswerCard label={t('answer')}>
          <WaitingLines label={t('submitting')} />
        </AnswerCard>
      );
    case 'unknown-language':
      return <UnknownLanguageNote />;
    case 'needs-tap':
      return <NeedsTap request={state.request} />;
    case 'getting': {
      const { request, progress, bytes, isElsewhere } = state;
      return (
        <PackProgress
          request={request}
          progress={progress}
          bytes={bytes}
          isElsewhere={isElsewhere}
          onCancel={onCancel}
        />
      );
    }
    case 'stopped':
      return <StoppedNote stopped={state} onAgain={() => onAgain(state.request)} />;
    case 'sentence': {
      const { request, answer, entryId, better } = state;
      return (
        <SentenceCard
          key={entryId}
          request={request}
          answer={answer}
          entryId={entryId}
          studied={studiedSide(request, { active, ui })}
          hasTapHint={!hasTapped}
          better={better}
          onImprove={onImprove}
        />
      );
    }
    case 'word': {
      const { request, answer, lexicon, word, entryId } = state;
      return (
        <WordCard
          key={entryId}
          answer={answer}
          lexicon={lexicon}
          word={word}
          entryId={entryId}
          studied={studiedSide(request, { active, ui })}
        />
      );
    }
  }
}
