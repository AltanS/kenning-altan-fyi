/** The wish, once it is written. The field was dashed, and this is solid. */
import { PenLine } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '#app/lib/utils';
import { PANEL } from './panel';

export function WishLine({ text }: { text: string }) {
  const { t } = useTranslation('own');
  return (
    <div className={cn('px-4 py-3', PANEL)}>
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <PenLine aria-hidden="true" className="size-3.5 shrink-0 text-target" />
        {t('yourWish')}
      </p>
      <p className="mt-1 font-mono text-lg leading-snug wrap-anywhere">{text}</p>
    </div>
  );
}
