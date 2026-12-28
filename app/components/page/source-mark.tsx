/** Where an answer comes from. The one component that draws it, so no screen invents a fifth mark. */
import { BookOpen, ChevronDown, Cpu, HardDrive, Languages, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { PILL, pillClasses } from '#app/components/page/status-pill';
import type { SourceMark as Source } from '#app/lib/dictionary/contracts';
import { cn } from '#app/lib/utils';

interface Mark {
  icon: LucideIcon;
  name: string;
  className: string;
}

/** A guess looks like a guess: its line is broken. Text of the model has the dots and the violet of every model. */
const MARKS = {
  list: { icon: BookOpen, name: 'word:sourceList', className: pillClasses('quiet') },
  device: { icon: HardDrive, name: 'word:sourceDevice', className: pillClasses('quiet') },
  guess: { icon: Languages, name: 'word:sourceGuess', className: cn(PILL, 'border-dashed border-border-strong bg-card') },
  model: { icon: Cpu, name: 'word:sourceAi', className: pillClasses('hint') },
} satisfies Record<Source, Mark>;

export function SourceMark({ source }: { source: Source }) {
  const { t } = useTranslation('word');
  const { icon: Icon, name, className } = MARKS[source];
  return (
    <span className={className}>
      <Icon className="size-3.25 shrink-0" aria-hidden="true" />
      {t(name)}
    </span>
  );
}

/**
 * The mark of what Kenning brings itself. An AI wrote the word list and the phrasebook, and no person has checked them.
 * The mark says so when it is tapped, wherever such an answer stands, and leads to the Sources page. It is a native
 * disclosure, so it opens with the keyboard too. `isPhrase`: the phrasebook is a part of the list, under its own name.
 */
export function OwnSource({ isPhrase = false, className }: { isPhrase?: boolean; className?: string }) {
  const { t } = useTranslation(['word', 'common']);
  return (
    <details className={cn('group/source text-xs', className)}>
      <summary
        className={cn(
          pillClasses('quiet'),
          'relative cursor-pointer list-none bg-card outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden',
          // The mark stays small, the place to tap is 44 px.
          'before:absolute before:-inset-x-1 before:top-1/2 before:h-11 before:-translate-y-1/2',
        )}
      >
        <BookOpen className="size-3.25" aria-hidden="true" />
        {t(isPhrase ? 'sourcePhrasebook' : 'sourceList')}
        <span className="sr-only">, {t('sourceOwnWho')}</span>
        <ChevronDown className="size-3.25 group-open/source:rotate-180" aria-hidden="true" />
      </summary>
      <p className="mt-3 text-muted-foreground">{t('sourceOwnHint')}</p>
      <Link
        to="/attribution#content"
        className="inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline"
      >
        {t('common:nav.sources')}
      </Link>
    </details>
  );
}
