/** A sentence in the language the reader studies. Each word is a button, and its note opens under the line or the desk. */
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { late } from '#app/components/late';
import { useNoteSlot } from '#app/components/page/note-slot';
import { useEscape } from '#app/components/page/use-escape';
import type { Lang } from '#app/lib/lang';
import { keepWordTapped } from '#app/lib/page/tapped-word';
import { lineTokens, nextWord } from '#app/lib/page/tokens';
import { useStore } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';

const WordNote = late(async () => (await import('#app/components/page/word-note')).WordNote);

export interface StudyLineProps {
  text: string;
  lang: Lang;
  /** The language the notes explain the words in. */
  into: Lang;
  /** The same sentence in `into`, kept with a word as its context. */
  gloss: string | null;
  entryId: string | null;
  goesIntoPractice?: boolean;
  size?: 'large' | 'small';
}

/**
 * Dots in cobalt under each word, and a small card around the open one. The line and the room of that card are there
 * from the start, and the letters of the mono face are equally wide in bold, so opening a word moves nothing. The card
 * is narrow, because the mark after a word stands close to it.
 */
const WORD = cn(
  'relative -mx-[0.05em] max-w-full cursor-pointer rounded-md border border-transparent px-[0.14em] py-[0.08em] leading-tight whitespace-normal outline-none',
  'underline decoration-target decoration-dotted decoration-2 underline-offset-4',
  // The word is as high as its letters, the place to tap is 44 px.
  'before:absolute before:inset-x-0 before:top-1/2 before:h-11 before:-translate-y-1/2',
  'hover:text-target hover:decoration-solid focus-visible:ring-[3px] focus-visible:ring-ring/50',
  'aria-expanded:border-target aria-expanded:bg-card aria-expanded:font-semibold aria-expanded:text-target aria-expanded:no-underline aria-expanded:shadow-xs',
  'motion-safe:transition-colors motion-safe:duration-150',
);

export function StudyLine({
  text,
  lang,
  into,
  gloss,
  entryId,
  goesIntoPractice = true,
  size = 'large',
}: StudyLineProps) {
  const { t } = useTranslation('translate');
  const store = useStore();
  const noteId = useId();
  const line = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<number, HTMLButtonElement>());
  const [open, setOpen] = useState<number | null>(null);
  // One stop for the Tab key, and the arrows move inside the line.
  const [stop, setStop] = useState(0);
  const tokens = lineTokens(text);
  const words = tokens.filter((token) => token.word !== '');
  const opened = open === null ? undefined : words[open];

  const close = (): void => {
    if (open !== null) buttons.current.get(open)?.focus();
    setOpen(null);
  };
  const onWordKey = (event: KeyboardEvent, at: number): void => {
    const next = nextWord(event.key, { at, count: words.length });
    if (next === null) return;
    event.preventDefault();
    setStop(next);
    buttons.current.get(next)?.focus();
  };
  useEscape(line, open !== null, close);
  const slot = useNoteSlot();
  const note = opened !== undefined && open !== null && (
    <WordNote
      key={opened.key}
      id={noteId}
      surface={opened.word}
      isFirst={open === 0}
      lang={lang}
      into={into}
      sentence={text}
      sentenceGloss={gloss}
      entryId={entryId}
      goesIntoPractice={goesIntoPractice}
      onClose={close}
      className={slot === null ? 'mt-2 mb-3' : undefined}
    />
  );

  return (
    <div ref={line}>
      <p lang={lang} className="sr-only">
        {text}
      </p>
      <fieldset
        aria-label={t('wordsGroup')}
        className={cn(
          // The line breaks of the text stand between the words. All other white space is one space, as anywhere.
          'min-w-0 font-mono whitespace-pre-line wrap-anywhere',
          size === 'large' ? 'text-[1.375rem] leading-11' : 'text-lg leading-10',
        )}
        lang={lang}
      >
        {tokens.map((token) => {
          const breaks = '\n'.repeat(token.breaks);
          if (token.word === '') {
            return (
              <span key={token.key}>
                {breaks}
                {token.before}{' '}
              </span>
            );
          }
          const at = words.indexOf(token);
          return (
            // A mark stays with its word at the end of a line. A long word may still break inside.
            <span key={token.key}>
              {breaks}
              <span className="whitespace-nowrap">
                {token.before}
                <button
                  ref={(element) => {
                    if (element === null) buttons.current.delete(at);
                    if (element !== null) buttons.current.set(at, element);
                  }}
                  type="button"
                  tabIndex={at === stop ? 0 : -1}
                  aria-expanded={at === open}
                  aria-controls={at === open ? noteId : undefined}
                  className={WORD}
                  onClick={() => {
                    setStop(at);
                    setOpen(at === open ? null : at);
                    // The sentence of a first visit is a sample. Who taps there still gets the hint once.
                    if (goesIntoPractice) void keepWordTapped(store);
                  }}
                  onKeyDown={(event) => onWordKey(event, at)}
                >
                  {token.word}
                </button>
                {token.after}
              </span>{' '}
            </span>
          );
        })}
      </fieldset>
      {slot === null ? note : createPortal(note, slot)}
    </div>
  );
}
