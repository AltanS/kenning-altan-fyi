import { useState } from 'react';
import { Flag } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { late } from '#app/components/late';
import type { ReportSheetProps } from '#app/components/shared-courses/report-sheet';
import { cn } from '#app/lib/utils';
import { TextButton } from '../ui/text-link';

const ReportSheet = late(async () => (await import('#app/components/shared-courses/report-sheet')).ReportSheet);

export interface ReportButtonProps extends Pick<ReportSheetProps, 'course' | 'exercise'> {
  className?: string;
}

/** For a course by others. `exercise: null` reports the whole course. */
export function ReportButton({ course, exercise, className }: ReportButtonProps) {
  const { t } = useTranslation('shared');
  const [isOpen, setIsOpen] = useState(false);
  /** A list of exercises has a button for each, and most of them never open a sheet. */
  const [wasOpened, setWasOpened] = useState(false);
  return (
    <>
      <TextButton
        className={cn('text-muted-foreground hover:text-foreground', className)}
        aria-haspopup="dialog"
        onClick={() => {
          setWasOpened(true);
          setIsOpen(true);
        }}
      >
        <Flag aria-hidden="true" />
        {t(exercise === null ? 'report' : 'reportExercise')}
      </TextButton>
      {wasOpened && <ReportSheet course={course} exercise={exercise} open={isOpen} onOpenChange={setIsOpen} />}
    </>
  );
}
