import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { late } from '#app/components/late';
import { PANEL } from '#app/components/own-course/panel';
import { formatUsd } from '#app/components/own-course/use-format';
import { Button } from '#app/components/ui/button';
import type { OwnCourse } from '#app/lib/own-course/format';
import { CourseRow, ROW_BUTTON } from './course-row';

/** The maker comes with it. It is loaded with the page, and its worker starts when the dialog opens. */
const RewriteDialog = late(async () => (await import('./rewrite-dialog')).RewriteDialog);

export interface RewriteRowProps {
  course: OwnCourse;
  partId: string;
  /** The place of the part in the course, from 1. */
  n: number;
}

/** "Write this part again", beside a part of the learner's own course. */
export function RewriteRow(props: RewriteRowProps) {
  const { t, i18n } = useTranslation('own');
  const [isOpen, setIsOpen] = useState(false);
  /** Nobody asks for a price before the dialog opens, because a provider answers it. */
  const [priceUsd, setPriceUsd] = useState<number | null>(null);
  const hint = priceUsd === null ? t('againHint') : t('againHintPrice', { price: formatUsd(priceUsd, i18n.language) });
  return (
    <div className={PANEL}>
      <CourseRow icon={RefreshCw} title={t('again')} hint={hint}>
        <Button type="button" variant="outline" className={ROW_BUTTON} onClick={() => setIsOpen(true)}>
          {t('againAction')}
        </Button>
      </CourseRow>
      <RewriteDialog {...props} isOpen={isOpen} onOpenChange={setIsOpen} onPrice={setPriceUsd} />
    </div>
  );
}
