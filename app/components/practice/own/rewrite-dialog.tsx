/** What it costs to write one part again, what was wrong with it, and then the way to the page that shows the writing. */
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { Link } from '#app/components/link';
import { useChoice, type ModelChoice } from '#app/components/own-course/use-choice';
import { formatUsd } from '#app/components/own-course/use-format';
import { useMaker, usePrice } from '#app/components/own-course/use-maker';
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
import { MAKE_PATH } from '#app/lib/own-course/addresses';
import { maker } from '#app/lib/own-course/client';
import type { RewriteRowProps } from './rewrite-row';

const NOTE_MAX = 300;

interface ContentProps extends RewriteRowProps {
  choice: ModelChoice;
  onPrice: (usd: number | null) => void;
}

/** The hooks of the maker start its worker, so they stand inside the open dialog. */
function RewriteContent({ course, partId, n, choice, onPrice }: ContentProps) {
  const { t, i18n } = useTranslation('own');
  const navigate = useNavigate();
  const noteId = useId();
  const [note, setNote] = useState('');
  const { account, run, isRunKnown } = useMaker();
  const price = usePrice(choice.models);
  const partUsd = price?.partUsd ?? null;
  const isConnected = account?.connected === true;

  useEffect(() => onPrice(partUsd), [partUsd, onPrice]);

  const writeAgain = (): void => {
    const { models, limitUsd } = choice;
    const said = note.trim();
    maker.send({ type: 'rewrite', course, partId, note: said === '' ? null : said, models, limitUsd });
    void navigate(MAKE_PATH);
  };

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('againTitle', { n })}</AlertDialogTitle>
        <AlertDialogDescription>
          {partUsd !== null && `${t('againPrice', { price: formatUsd(partUsd, i18n.language) })} `}
          {t('againBody')}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {run !== null && (
        <p className="text-sm font-medium max-sm:text-center">
          {t('againOpenRun', { title: run.plan?.title ?? run.wish.request })}
        </p>
      )}
      {account !== null && !isConnected && <p className="text-sm max-sm:text-center">{t('againConnect')}</p>}
      {isConnected && (
        <div>
          <label htmlFor={noteId} className="mb-1.5 block text-sm">
            {t('againWhat')}
          </label>
          <Textarea id={noteId} value={note} maxLength={NOTE_MAX} onChange={(event) => setNote(event.target.value)} />
        </div>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel className="h-11">{t('againNot')}</AlertDialogCancel>
        {account === null || isConnected ?
          <AlertDialogAction className="h-11" disabled={!isConnected || !isRunKnown} onClick={writeAgain}>
            {t('againAction')}
          </AlertDialogAction>
        : <Button asChild className="h-11">
            <Link to="/settings#model">{t('againSettings')}</Link>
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
  const choice = useChoice();
  return (
    <AlertDialog open={isOpen && choice !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>{choice !== null && <RewriteContent {...props} choice={choice} />}</AlertDialogContent>
    </AlertDialog>
  );
}
