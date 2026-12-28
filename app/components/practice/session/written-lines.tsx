import { useState } from 'react';
import { Check, Pencil, RotateCcw, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import type { Card } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { SentenceAuthors } from '../text/sentence-authors';
import { AnswerLine } from '../text/target-text';
import { Pill } from '../ui/pill';
import { TextButton } from '../ui/text-link';
import { LINE_TONES, lineNote, type StatusIcon } from './line-status';
import type { WrittenLine } from './written-line';

const ICONS = {
  check: Check,
  again: RotateCcw,
  pencil: Pencil,
  none: undefined,
} as const satisfies Record<StatusIcon, LucideIcon | undefined>;

/** So many stay in sight beside the exercise. The rest is one tap away. */
const NEWEST = 5;

export interface WrittenLinesProps {
  lines: readonly WrittenLine[];
  cards: ReadonlyMap<string, Card>;
  today: number;
  lang: Lang;
  /** The line with this id has just been written. Only it moves into place. */
  newestId: string | null;
  /** True at the end, when no answer can move a date any more. */
  isFinal: boolean;
}

/** What was solved: every line whole, with its answer in ink. Beside a running exercise the newest one is the first. */
export function WrittenLines({ lines, cards, today, lang, newestId, isFinal }: WrittenLinesProps) {
  const { t } = useTranslation('session');
  const [isWhole, setIsWhole] = useState(false);
  const isShort = !isFinal && !isWhole && lines.length > NEWEST;
  const ordered = isFinal ? lines : lines.toReversed();
  const shown = isShort ? ordered.slice(0, NEWEST) : ordered;
  return (
    <>
      <ol aria-label={t('endPage')} className={cn('grid gap-2', isFinal && 'lg:grid-cols-2')}>
        {shown.map((line) => {
          const note = lineNote({ line, card: cards.get(line.itemKey), today, isFinal, t });
          return (
            <li
              key={line.id}
              className={cn(
                'rounded-lg border bg-surface-subtle px-3 py-2.5',
                line.id === newestId &&
                  'motion-safe:animate-in motion-safe:fade-in-20 motion-safe:slide-in-from-top-2 motion-safe:duration-[260ms]',
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-[0.9375rem] leading-snug wrap-anywhere">
                    <AnswerLine parts={line.parts} lang={lang} />
                  </p>
                  {line.gloss !== null && (
                    <p lang={line.gloss.lang} className="mt-0.5 text-xs text-muted-foreground">
                      {line.gloss.text}
                    </p>
                  )}
                </div>
                {note !== null && (
                  <Pill tone={LINE_TONES[line.status]} icon={ICONS[note.icon]} className="shrink-0">
                    {note.text}
                  </Pill>
                )}
              </div>
              <SentenceAuthors authors={line.authors} className="-mb-2.5" />
            </li>
          );
        })}
      </ol>
      {isShort && (
        <TextButton onClick={() => setIsWhole(true)} className="mt-1">
          {t('railAll', { n: lines.length })}
        </TextButton>
      )}
    </>
  );
}
