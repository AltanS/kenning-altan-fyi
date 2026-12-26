/**
 * The sheet that sends one course to the community. It shows word for word what is sent, asks for a public name
 * and for the tick on the licence, and says for every refusal what to do next. While `COURSE_LICENCE` is null it
 * says that sharing is not open yet.
 */
import { useTranslation } from 'react-i18next';

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '#app/components/ui/sheet';
import { useEffectiveUserId } from '#app/hooks/use-effective-user-id';
import { useMe } from '#app/hooks/use-me';
import type { ShelfCourse } from '#app/lib/own-course/shelf';
import { COURSE_LICENCE, type CourseLicence } from '#app/lib/shared-courses/contract';
import { sheetViewOf } from '#app/lib/shared-courses/share-state';
import { AccountWays } from './account-ways';
import { ShareForm } from './share-form';

export interface ShareSheetProps {
  shelfCourse: ShelfCourse;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The name of the last send, to start with. */
  lastName?: string | null;
  /** After the course was taken into the queue. */
  onSent?: () => void;
}

export function ShareSheet({ open, onOpenChange, ...content }: ShareSheetProps) {
  const { t } = useTranslation('shared');
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
        <SheetHeader className="pr-14">
          <SheetTitle className="text-xl">{t('shareTitle')}</SheetTitle>
          <SheetDescription className={COURSE_LICENCE === null ? 'sr-only' : 'text-foreground'}>{t('shareBody')}</SheetDescription>
        </SheetHeader>
        <ShareContent {...content} licence={COURSE_LICENCE} onDone={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}

interface ShareContentProps extends Pick<ShareSheetProps, 'shelfCourse' | 'lastName' | 'onSent'> {
  licence: CourseLicence | null;
  onDone: () => void;
}

export function ShareContent({ shelfCourse, lastName, onSent, licence, onDone }: ShareContentProps) {
  const { t } = useTranslation('shared');
  const me = useMe();
  const userId = useEffectiveUserId();
  if (licence === null) {
    return (
      <output className="block px-4 text-sm">{t('shareNotOpen')}</output>
    );
  }
  const view = sheetViewOf({ isOpen: true, userId, meStatus: me.status });
  if (view === 'account') return <AccountWays />;
  if (userId === null) {
    return (
      <output className="block px-4 text-sm">{t('shareNotSent')}</output>
    );
  }
  return (
    <ShareForm
      course={shelfCourse.course}
      userId={userId}
      licence={licence}
      lastName={lastName ?? null}
      onSent={() => {
        onSent?.();
        onDone();
      }}
    />
  );
}

