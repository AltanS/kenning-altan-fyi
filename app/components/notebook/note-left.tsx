import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '#app/lib/utils';

/** How many characters are left, once it gets tight. The field names it with `aria-describedby`. */
export function NoteLeft({ id, left }: { id: string; left: number | null }) {
  const { t } = useTranslation('notebook');
  if (left === null) return null;
  const isTooLong = left < 0;
  return (
    <p id={id} aria-live="polite" className={cn('flex items-center gap-1.5 text-xs tabular-nums', isTooLong ? 'text-miss' : 'text-muted-foreground')}>
      {/* A sign beside the colour, which alone says nothing to many readers. */}
      {isTooLong && <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />}
      {isTooLong ? t('noteTooLong', { count: -left }) : t('noteLeft', { count: left })}
    </p>
  );
}
