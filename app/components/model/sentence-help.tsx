/** What a model can do with one translated sentence: match its parts, and translate it a second time. */
import { Cpu } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { shownProblem } from '#app/components/practice/talk/talk-problem';
import { Button } from '#app/components/ui/button';
import type { TutorModel } from '#app/lib/ai/tutor/contracts';
import { AskNotice, AskProblem } from './ask-problem';
import { PlaceLine, whoOf } from './model-line';
import { QuietButton } from './quiet-button';
import { SecondTranslation, useSecondTranslation, type SecondRequestProps } from './second-translation';
import { MAX_EXPLAINED, type SentenceAnchor } from './sentence-notes-run';
import { NotesBox } from './sentence-notes-view';
import { useTutorServices } from './tutor-services';
import { useLiveModel } from './use-live-model';
import { useSentenceNotes, type SentenceNotes } from './use-sentence-notes';

const ROW_MS = 420;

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

interface NotesProps {
  notes: SentenceNotes;
  anchor: SentenceAnchor;
  model: TutorModel;
}

function Notes({ notes, anchor, model }: NotesProps) {
  const { t } = useTranslation('explain');
  const { tutor } = useTutorServices();
  const { state, noteId, explain, close, keep, drop } = notes;
  const { lang, translationLang } = anchor;
  const revealed = useRevealed(state.phase === 'shown' ? state.parts.length : 0);
  const box = { lang, translationLang, noteId, onKeep: keep, onDrop: drop };
  switch (state.phase) {
    case 'idle':
      return null;
    case 'reading':
      return <NotesBox {...box} by={null} parts={[]} examples={null} isWriting />;
    case 'none':
      return (
        <div className="mt-3 border-t pt-3">
          <AskNotice text={t('noNotes')} />
        </div>
      );
    case 'problem':
      return (
        <div className="mt-3 border-t pt-3">
          <AskProblem
            problem={shownProblem(state.problem)}
            who={whoOf(model)}
            onAgain={explain}
            onClose={close}
            hasWords={false}
          />
        </div>
      );
    case 'shown': {
      const { parts, examples, mark, isComplete } = state;
      const isAllShown = revealed >= parts.length;
      const info = tutor.infoOf({ family: mark.family, cls: mark.cls, move: 'sentence-parts', lang });
      return (
        <NotesBox
          {...box}
          by={{ mark, info }}
          parts={parts.slice(0, revealed)}
          examples={isAllShown ? examples : null}
          isWriting={!isComplete || !isAllShown}
        />
      );
    }
  }
}

export interface SentenceHelpProps {
  anchor: SentenceAnchor;
  /** null: a sentence of the phrasebook needs no second opinion. */
  second: SecondRequestProps | null;
}

/** The two buttons and what came of them. */
export function Help({ anchor, second: request, model }: SentenceHelpProps & { model: TutorModel }) {
  const { t } = useTranslation(['explain', 'tutor']);
  const notes = useSentenceNotes(anchor);
  const { text, translation, lang, translationLang } = anchor;
  const second = useSecondTranslation(request ?? { text, from: lang, to: translationLang, first: translation });
  const canExplain = notes.state.phase === 'idle' && text.length <= MAX_EXPLAINED;
  const canTranslate = request !== null && second.state.kind === 'idle';
  return (
    <>
      {(canExplain || canTranslate) && (
        <div className="mt-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            {canExplain && (
              <Button type="button" variant="outline" className="min-h-11" onClick={notes.explain}>
                <Cpu aria-hidden="true" />
                {t('explain:action')}
              </Button>
            )}
            {canTranslate && (
              <QuietButton className="h-auto min-h-11 text-left whitespace-normal" onClick={second.ask}>
                {t('tutor:page.secondAction', { model: model.label })}
              </QuietButton>
            )}
          </div>
          {/* A tap sends the sentence, so the place stands here too. The open field below says it for the whole card. */}
          <div className="mt-1.5 mb-3 in-[section:has([data-asks])]:hidden">
            <PlaceLine who={whoOf(model)} />
          </div>
        </div>
      )}
      <SecondTranslation second={second} model={model} to={request?.to ?? translationLang} />
      <Notes notes={notes} anchor={anchor} model={model} />
    </>
  );
}

/** Nothing without a model. A new sentence is a new question: nothing of the old answer stays. */
export function SentenceHelp(props: SentenceHelpProps) {
  const model = useLiveModel();
  const { arrival } = useTutorServices();
  const coming = useSyncExternalStore(arrival.subscribe, arrival.read, arrival.read);
  if (model === null || model === undefined) return null;
  // Its file is still on the way, so it could only refuse.
  if (model.place === 'device' && coming !== null) return null;
  return <Help key={JSON.stringify([props.anchor, props.second])} {...props} model={model} />;
}
