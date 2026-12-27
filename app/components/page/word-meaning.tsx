/** The lines that a looked-up word is drawn with: its translation, large, and the word itself, small. */
import type { ReactNode } from 'react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { LangNotes } from '#app/components/lang-notes';
import type { ListSense, PartOfSpeech } from '#app/lib/dictionary/contracts';
import { plain, type Lang } from '#app/lib/lang';
import type { ShownWord } from '#app/lib/page/learner-word';
import { cn } from '#app/lib/utils';

export interface TranslationProps {
  shown: ShownWord;
  lang: Lang;
  /** One answer alone stands in the largest letters. */
  isAlone: boolean;
  isGuess?: boolean;
  hint?: string | null;
  /** The radio button that picks this meaning, and the text that tells it from the others. */
  picks?: { inputId: string; hintId: string };
  /** Star, listen and copy, where they act on this word. */
  children: ReactNode;
}

export function Translation({ shown, lang, isAlone, isGuess = false, hint = null, picks, children }: TranslationProps) {
  const { text, others } = shown;
  return (
    <>
      {/* A long word takes the whole line and its buttons the next one: it is never cut to make room for them. */}
      <div className="-mr-2 flex min-h-11 flex-wrap items-center gap-x-2">
        <p
          lang={lang}
          className={cn(
            'max-w-full grow font-mono leading-snug tracking-tight wrap-anywhere',
            isAlone ? 'text-[1.625rem]' : 'text-[1.375rem]',
            !isGuess && 'font-semibold',
          )}
        >
          {
            picks === undefined ?
              text
              // The whole meaning is the place to tap. The buttons in it lie above.
            : <label htmlFor={picks.inputId} className="cursor-pointer before:absolute before:inset-0">
                {text}
              </label>

          }
        </p>
        {children !== null && <div className="relative ml-auto flex shrink-0">{children}</div>}
      </div>
      {(others.length > 0 || hint !== null) && (
        <p id={picks?.hintId}>
          {others.length > 0 && <span lang={lang}>{others.join(', ')}</span>}
          {hint !== null && <span className="text-sm text-muted-foreground"> {hint}</span>}
        </p>
      )}
    </>
  );
}

export interface TypedWordProps {
  head: string;
  lang: Lang;
  pos: PartOfSpeech;
  plural: string | null;
  children: ReactNode;
}

/** The word that was asked for, with its grammar: "station, noun, plural stations". */
export function TypedWord({ head, lang, pos, plural, children }: TypedWordProps) {
  const { t } = useTranslation('word');
  return (
    <div className="-mr-2 flex items-center gap-2">
      <p className="min-w-0 flex-1 text-sm text-muted-foreground">
        <span lang={lang} className="font-mono text-base text-foreground wrap-anywhere">
          {head}
        </span>
        , {t(`pos.${pos}`)}
        {plural !== null && (
          <>
            , {t('plural')}{' '}
            <span lang={lang} className="font-mono">
              {plural}
            </span>
          </>
        )}
      </p>
      {children !== null && <div className="relative flex shrink-0">{children}</div>}
    </div>
  );
}

export interface MeaningProps {
  sense: ListSense;
  shown: ShownWord;
  lang: Lang;
  into: Lang;
  isAlone: boolean;
  /** Left out where there is nothing to pick. */
  pick?: { name: string; isPicked: boolean; onPick: () => void };
  /** The buttons of the translation, null where another meaning has them. */
  actions: ReactNode;
  /** The typed word, where it belongs to this meaning alone. */
  typed: ReactNode;
}

/** One meaning: what it is called, which one it is, and a sentence with it. */
export function Meaning({ sense, shown, lang, into, isAlone, pick, actions, typed }: MeaningProps) {
  const id = useId();
  const { hint, notes, example } = sense;
  const picks = pick === undefined ? undefined : { inputId: id, hintId: `${id}-hint` };
  return (
    <div className={cn('relative py-1', pick !== undefined && 'grid grid-cols-[1.25rem_1fr] gap-x-2.5')}>
      {pick !== undefined && (
        <input
          id={id}
          type="radio"
          name={pick.name}
          checked={pick.isPicked}
          onChange={pick.onPick}
          aria-describedby={hint === null && shown.others.length === 0 ? undefined : `${id}-hint`}
          className="mt-3.25 size-4.5 accent-primary"
        />
      )}
      <div className="min-w-0">
        <Translation shown={shown} lang={into} isAlone={isAlone} hint={hint} picks={picks}>
          {actions}
        </Translation>
        <LangNotes notes={notes} />
        {typed}
        {example !== null && (
          <p className="mt-1 text-sm">
            <span lang={lang} className="block">
              {plain(example.target)}
            </span>
            <span lang={into} className="block text-muted-foreground">
              {example.gloss}
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
