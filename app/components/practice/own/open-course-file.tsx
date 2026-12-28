/** "Open a course file": puts the course of a file on the shelf, and goes to its page. */
import { useRef, useState } from 'react';
import { FileInput } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import { FaultLine } from '#app/components/own-course/fault-line';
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
import { readCourseFile } from '#app/lib/own-course/course-file';
import type { OwnCourse } from '#app/lib/own-course/format';
import { createShelf, type Saved } from '#app/lib/own-course/shelf';
import { reportError } from '#app/lib/report-error';
import { StoreError } from '#app/lib/store/store-error';
import { useStore } from '#app/lib/store/use-live';
import { TextButton } from '../ui/text-link';
import { ownCoursePath } from './paths';

const FAULTS = {
  invalid: 'fileInvalid',
  'too-large': 'fileTooLarge',
  'newer-app': 'fileNewerApp',
  'not-saved': 'fileNotSaved',
} as const;

/** What the learner is told when the course of the file did not simply come in. */
const NEWS = {
  added: null,
  'added-as-copy': 'fileIsCopy',
  'same-version-here': 'fileIsHere',
  'newer-version-here': 'fileIsOlder',
} as const satisfies Record<Exclude<Saved, 'older-version-here'>, string | null>;

export function OpenCourseFile() {
  const { t } = useTranslation('own');
  const store = useStore();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fault, setFault] = useState<keyof typeof FAULTS | null>(null);
  /** A newer version than the one here. Taking it is the choice of the learner. */
  const [newer, setNewer] = useState<OwnCourse | null>(null);

  const goTo = ({ id }: Pick<OwnCourse, 'id'>): void => void navigate(ownCoursePath(id));

  /** Nothing of the file is shown or reported before it was read as a course. */
  const attempt = async (work: () => Promise<void>): Promise<void> => {
    setFault(null);
    try {
      await work();
    } catch (cause) {
      if (cause instanceof StoreError && cause.kind === 'course-newer-app') return setFault('newer-app');
      reportError(cause, { operation: 'open-course-file' });
      setFault('not-saved');
    }
  };

  const open = (file: File): Promise<void> =>
    attempt(async () => {
      const read = readCourseFile(await file.text());
      if (!read.ok) return setFault(read.refusal);
      const { course } = read;
      const { saved, id } = await createShelf({ store }).save({ course, origin: { from: 'file' } });
      if (saved === 'older-version-here') return setNewer(course);
      const news = NEWS[saved];
      if (news !== null) toast(t(news));
      goTo({ id });
    });

  const take = (course: OwnCourse): Promise<void> =>
    attempt(async () => {
      await createShelf({ store }).replace({ course });
      goTo(course);
    });

  return (
    <>
      <TextButton onClick={() => inputRef.current?.click()}>
        <FileInput aria-hidden="true" />
        {t('wayFile')}
      </TextButton>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          // The same file again is a change too.
          event.target.value = '';
          if (file !== undefined) void open(file);
        }}
      />
      {fault !== null && (
        <FaultLine className="mt-0 w-full">{t(FAULTS[fault])}</FaultLine>
      )}
      <AlertDialog open={newer !== null} onOpenChange={(isOpen) => !isOpen && setNewer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('fileNewerTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('fileNewerBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">{t('fileKeepMine')}</AlertDialogCancel>
            <AlertDialogAction className="h-11" onClick={() => newer !== null && void take(newer)}>
              {t('fileTake')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
