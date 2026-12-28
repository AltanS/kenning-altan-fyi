/** After a talk: single lines of the learner, each with another way to say it. Ideas of a model, and no marks. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { infoKey, InfoText, ModelLine, type ModelWho } from '#app/components/model/model-line';
import { QuietButton } from '#app/components/model/quiet-button';
import { Button } from '#app/components/ui/button';
import type { InfoLine } from '#app/lib/ai/tutor/ask-table';
import type { Suggestion } from '#app/lib/ai/tutor/contracts';
import { plain, type Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import { ExplainText } from '../text/explain-text';
import { InkedParts, Target } from '../text/target-text';
import { FOCAL_PANEL } from '../ui/panel';
import { inkChanges, practiceWord } from './changed-words';
import type { TalkEndActions } from './use-talk-end';

export interface SuggestionTextProps {
  suggestion: Suggestion;
  lang: Lang;
}

/** What was written, the other way to say it, and one sentence about it. A kept note shows the same. */
export function SuggestionText({ suggestion, lang }: SuggestionTextProps) {
  const { t } = useTranslation('tutor');
  const { said, better, note, changed } = suggestion;
  return (
    <>
      <p className="text-xs text-muted-foreground">{t('talk.said')}</p>
      <p className="text-lg wrap-anywhere text-muted-foreground">
        <Target lang={lang}>
          <InkedParts
            parts={inkChanges(
              said,
              changed.map(({ from }) => from),
            )}
          />
        </Target>
      </p>
      <p className="mt-3 text-xs text-muted-foreground">{t('talk.other')}</p>
      <p className="text-lg wrap-anywhere">
        <Target lang={lang}>
          <InkedParts
            parts={inkChanges(
              better,
              changed.map(({ to }) => to),
            )}
          />
        </Target>
      </p>
      {note !== null && (
        <p className="mt-3 max-w-[60ch]">
          <ExplainText text={plain(note)} lang={lang} />
        </p>
      )}
    </>
  );
}

type RowState = 'open' | 'busy' | 'added' | 'updated' | 'kept';

interface SuggestionRowProps extends SuggestionTextProps {
  actions: Pick<TalkEndActions, 'keepOne' | 'practise'>;
}

function SuggestionRow({ suggestion, lang, actions }: SuggestionRowProps) {
  const { t } = useTranslation('tutor');
  const [state, setState] = useState<RowState>('open');
  const [canPractise, setCanPractise] = useState(true);
  const word = practiceWord(suggestion);

  async function practise(): Promise<void> {
    setState('busy');
    const result = await actions.practise(suggestion);
    if (result?.state === 'no-gap') setCanPractise(false);
    setState(result === null || result.state === 'no-gap' ? 'open' : result.state);
  }

  async function keep(): Promise<void> {
    setState('busy');
    setState((await actions.keepOne(suggestion)) ? 'kept' : 'open');
  }

  const done = {
    added: t('talk.added', { word }),
    updated: t('talk.updated', { word }),
    kept: t('talk.noteKept'),
  };
  const isOpen = state === 'open' || state === 'busy';
  return (
    <li className="min-w-0 rounded-xl border bg-surface-subtle p-4">
      <SuggestionText suggestion={suggestion} lang={lang} />
      <div aria-live="polite">
        {!isOpen && (
          <p className="mt-2 flex min-h-11 items-center gap-2 text-sm">
            <Check aria-hidden="true" className="size-4 shrink-0 text-success" />
            <span className="min-w-0">{done[state]}</span>
          </p>
        )}
      </div>
      {isOpen && (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
          {word !== null && canPractise && (
            <Button
              type="button"
              variant="outline"
              className="h-11 px-4"
              disabled={state === 'busy'}
              onClick={() => void practise()}
            >
              {t('talk.practise')}
            </Button>
          )}
          <QuietButton disabled={state === 'busy'} onClick={() => void keep()}>
            {t('talk.note')}
          </QuietButton>
        </div>
      )}
    </li>
  );
}

export interface SuggestionsProps {
  suggestions: readonly Suggestion[];
  lang: Lang;
  who: ModelWho;
  info: InfoLine;
  actions: Pick<TalkEndActions, 'keepOne' | 'practise'>;
  /** Keep the talk, talk again, and the way back. */
  children: ReactNode;
}

export function Suggestions({ suggestions, lang, who, info, actions, children }: SuggestionsProps) {
  const { t } = useTranslation('tutor');
  const isWeak = infoKey(info, 'suggestions') === 'info.suggestions.weak';
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headRef.current?.focus({ preventScroll: true });
    headRef.current?.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <section className={cn(FOCAL_PANEL, 'mt-4')}>
      <h3
        ref={headRef}
        tabIndex={-1}
        className="scroll-mt-20 text-2xl leading-tight font-semibold tracking-tight outline-none"
      >
        {t('talk.from', { model: who.model })}
      </h3>
      <p className="mt-2 max-w-[60ch] text-muted-foreground">{t('talk.fromBody')}</p>
      {isWeak && (
        <p className="mt-4 flex items-start gap-2 rounded-xl border bg-surface-subtle p-4 text-sm">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          <span className="min-w-0">
            <InfoText info={info} group="suggestions" />
          </span>
        </p>
      )}
      {!isWeak && <ModelLine who={who} info={info} group="suggestions" />}
      <ol className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
        {suggestions.map((suggestion) => (
          <SuggestionRow key={suggestion.id} suggestion={suggestion} lang={lang} actions={actions} />
        ))}
      </ol>
      <div className="mt-6 flex flex-wrap items-center gap-2">{children}</div>
    </section>
  );
}
