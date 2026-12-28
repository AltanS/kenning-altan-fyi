/** What it costs to write one part again, what was wrong with it, and then the way to the page that shows the writing. */
import { useEffect, useId, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { Link } from '#app/components/link';
import { BOX, INK } from '#app/components/own-course/tones';
import { useCourseModels } from '#app/components/own-course/use-course-models';
import { formatUsd } from '#app/components/own-course/use-format';
import { useRun } from '#app/components/own-course/use-maker';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#app/components/ui/alert-dialog';
import { Button } from '#app/components/ui/button';
import { Textarea } from '#app/components/ui/textarea';
import { MAKE_PATH, MODELS_PATH } from '#app/lib/own-course/addresses';
import { maker } from '#app/lib/own-course/client';
import { isFree, pricesOf, type CourseModels } from '#app/lib/own-course/course-models';
import { guessPrice } from '#app/lib/own-course/estimate';
import { cn } from '#app/lib/utils';
import type { RewriteRowProps } from './rewrite-row';

const NOTE_MAX = 300;

interface ContentProps extends RewriteRowProps {
  models: CourseModels;
  onPrice: (usd: number | null) => void;
}

/** The hooks of the maker start its worker, so they stand inside the open dialog. */
function RewriteContent({ course, partId, n, models, onPrice }: ContentProps) {
  const { t, i18n } = useTranslation('own');
  const navigate = useNavigate();
  const noteId = useId();
  const [note, setNote] = useState('');
  const { run, isRunKnown } = useRun();
  const isCostless = isFree(models);
  const partUsd = isCostless ? null : (guessPrice(pricesOf(models), 'course')?.partUsd ?? null);
  const chosen = models.reach === 'ready' ? models.chosen : null;

  useEffect(() => onPrice(partUsd), [partUsd, onPrice]);

  const writeAgain = (): void => {
    if (chosen === null) return;
    const said = note.trim();
    maker.send({ type: 'rewrite', course, partId, note: said === '' ? null : said, models: chosen, limitUsd: models.limitUsd });
    void navigate(MAKE_PATH);
  };

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('againTitle', { n })}</AlertDialogTitle>
        <AlertDialogDescription className="tabular-nums">
          {isCostless && `${t('priceFree')} `}
          {partUsd !== null && `${t('againPrice', { price: formatUsd(partUsd, i18n.language) })} `}
          {t('againBody')}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {run !== null && (
        <p className={cn('flex items-start gap-2 rounded-lg px-3 py-2 text-left text-sm', BOX.miss)}>
          <TriangleAlert aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', INK.miss)} />
          <span className="min-w-0 break-words">{t('againOpenRun', { title: run.plan?.title ?? run.wish.request })}</span>
        </p>
      )}
      {chosen === null && <p className="text-sm max-sm:text-center">{t('againConnect')}</p>}
      {chosen !== null && (
        <div>
          <label htmlFor={noteId} className="mb-1.5 block text-sm">
            {t('againWhat')}
          </label>
          <Textarea id={noteId} value={note} maxLength={NOTE_MAX} onChange={(event) => setNote(event.target.value)} />
        </div>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel className="h-11">{t('againNot')}</AlertDialogCancel>
        {chosen !== null ?
          <AlertDialogAction className="h-11" disabled={!isRunKnown} onClick={writeAgain}>
            {t('againAction')}
          </AlertDialogAction>
        : <Button asChild className="h-11">
            <Link to={MODELS_PATH}>{t('againSettings')}</Link>
          </Button>
        }
      </AlertDialogFooter>
    </>
  );
}

export interface RewriteDialogProps extends RewriteRowProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onPrice: (usd: number | null) => void;
}

export function RewriteDialog({ isOpen, onOpenChange, ...props }: RewriteDialogProps) {
  const models = useCourseModels();
  return (
    <AlertDialog open={isOpen && models !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>{models !== null && <RewriteContent {...props} models={models} />}</AlertDialogContent>
    </AlertDialog>
  );
}
