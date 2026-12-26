/** Where an answer comes from. The one component that draws it, so no screen invents a fifth mark. */
import { BookOpen, Cpu, HardDrive, Languages, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { SourceMark as Source } from '#app/lib/dictionary/contracts';
import { cn } from '#app/lib/utils';

interface Mark {
  icon: LucideIcon;
  name: string;
  className: string;
}

/** A guess looks like a guess: its line is broken. Text of the model has a full, dark line. */
const MARKS = {
  list: { icon: BookOpen, name: 'word:sourceList', className: '' },
  device: { icon: HardDrive, name: 'word:sourceDevice', className: '' },
  guess: { icon: Languages, name: 'word:sourceGuess', className: 'border-dashed' },
  model: { icon: Cpu, name: 'word:sourceAi', className: 'border-brand-ink font-semibold' },
} satisfies Record<Source, Mark>;

/** `isPhrase`: the phrasebook is a part of the list and has its mark, under its own name. */
export function SourceMark({ source, isPhrase = false }: { source: Source; isPhrase?: boolean }) {
  const { t } = useTranslation('word');
  const { icon: Icon, name, className } = MARKS[source];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs whitespace-nowrap',
        className,
      )}
    >
      <Icon className="size-3.25" aria-hidden="true" />
      {t(isPhrase ? 'word:sourcePhrasebook' : name)}
    </span>
  );
}

/**
 * The mark of what Kenning brings itself, with a plain word about who made it. An AI wrote the word list and the
 * phrasebook, and no person has checked them. So this says it openly, wherever such an answer stands.
 */
export function OwnSource({ isPhrase, className }: { isPhrase?: boolean; className?: string }) {
  const { t } = useTranslation('word');
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1', className)}>
      <SourceMark source="list" isPhrase={isPhrase} />
      <span className="text-xs text-muted-foreground">{t('sourceOwnHint')}</span>
    </div>
  );
}
