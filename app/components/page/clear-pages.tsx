import { useTranslation } from 'react-i18next';

import { TextButton } from '#app/components/page/text-button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '#app/components/ui/alert-dialog';
import { buttonVariants } from '#app/components/ui/button';
import { cn } from '#app/lib/utils';

/** Removes the written pages and nothing else. It cannot be undone, so it asks first. */
export function ClearPages({ onClear }: { onClear: () => void }) {
  const { t } = useTranslation(['notebook', 'common']);
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <TextButton>{t('clear')}</TextButton>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('clearTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('clearBody')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11">{t('common:common.cancel')}</AlertDialogCancel>
          <AlertDialogAction className={cn(buttonVariants({ variant: 'destructive' }), 'h-11')} onClick={onClear}>
            {t('clear')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
