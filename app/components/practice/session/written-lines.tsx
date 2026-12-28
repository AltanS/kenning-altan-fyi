import { Check, Pencil, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import type { Card } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { SentenceAuthors } from '../text/sentence-authors';
import { AnswerLine } from '../text/target-text';
import { lineNote, type StatusIcon } from './line-status';
import type { WrittenLine } from './written-line';

function NoteIcon({ icon }: { icon: StatusIcon }) {
  if (icon === 'check') return <Check aria-hidden="true" className="size-4 text-success" />;
  if (icon === 'again') return <RotateCcw aria-hidden="true" className="size-4" />;
  return icon === 'pencil' ? <Pencil aria-hidden="true" className="size-4" /> : null;
}

export interface WrittenLinesProps {
  lines: readonly WrittenLine[];
  cards: ReadonlyMap<string, Card>;
  today: number;
  lang: Lang;
  /** Lines from this index on were written in this session. Only they move into place. */
  firstNew: number;
  /** True at the end, when no answer can move a date any more. */
  isFinal: boolean;
}

/** The page so far: every solved line whole, with its answer in ink. */
export function WrittenLines({ lines, cards, today, lang, firstNew, isFinal }: WrittenLinesProps) {
  const { t } = useTranslation('session');
  if (lines.length === 0) return null;
  return (
    <ol aria-label={t('endPage')} className="border-t">
      {lines.map((line, index) => {
        const note = lineNote({ line, card: cards.get(line.itemKey), today, isFinal, t });
        return (
          <li
            key={line.id}
            className={cn(
              'grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-0.5 border-b py-3',
              // The ink rule says where the solved lines end and the line of now begins.
              !isFinal && 'last:border-brand-ink',
              index >= firstNew &&
                'motion-safe:animate-in motion-safe:fade-in-20 motion-safe:slide-in-from-bottom-3 motion-safe:duration-[260ms]',
            )}
          >
            <p className="min-w-0 text-[1.0625rem] wrap-anywhere">
              <AnswerLine parts={line.parts} lang={lang} />
            </p>
            <span className="flex min-h-5 items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              {note !== null && (
                <>
                  <NoteIcon icon={note.icon} />
                  {note.text}
                </>
              )}
            </span>
            {line.gloss !== null && (
              <p lang={line.gloss.lang} className="col-span-2 text-sm text-muted-foreground">
                {line.gloss.text}
              </p>
            )}
            <SentenceAuthors authors={line.authors} className="col-span-2 -mb-3" />
          </li>
        );
      })}
    </ol>
  );
}
