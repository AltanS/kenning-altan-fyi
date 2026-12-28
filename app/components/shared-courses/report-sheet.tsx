/**
 * A report about a shared course, or about one exercise of it. Nobody needs an account, and what is sent is the
 * course, the reason and the text, which the sheet says.
 */
import { useId, useState, type FormEvent } from 'react';
import { CircleCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ReadExercises } from '#app/components/own-course/course-reader';
import { exercisePlaces } from '#app/components/own-course/exercise-places';
import { FaultLine } from '#app/components/own-course/fault-line';
import { PANEL } from '#app/components/own-course/panel';
import { BOX, INK } from '#app/components/own-course/tones';
import { Button } from '#app/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '#app/components/ui/sheet';
import { Textarea } from '#app/components/ui/textarea';
import type { OwnCourse, OwnItem } from '#app/lib/own-course/format';
import { coursesClient, type Problem } from '#app/lib/shared-courses/client';
import { COURSE_LIMITS, REPORT_REASONS, type ReportReason } from '#app/lib/shared-courses/contract';
import { reportProblemKey } from '#app/lib/shared-courses/messages';
import { cn } from '#app/lib/utils';
import { ChoiceRow } from './choice-row';
import { MAIN_BUTTON } from './parts';

const REASON_KEYS = { language: 'reportLanguage', insult: 'reportHurts', copied: 'reportCopied', other: 'reportOther' } as const satisfies Record<ReportReason, string>;

export interface ReportSheetProps {
  course: Pick<OwnCourse, 'id' | 'version' | 'lang' | 'explainIn' | 'parts'>;
  /** null reports the whole course. */
  exercise: OwnItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ReportSheet({ course, exercise, open, onOpenChange }: ReportSheetProps) {
  const { t } = useTranslation('shared');
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg" aria-describedby={undefined}>
        <SheetHeader className="pr-14">
          <SheetTitle className="font-display text-xl tracking-tight">{t(exercise === null ? 'report' : 'reportExercise')}</SheetTitle>
          <SheetDescription className="sr-only">{t('reportNote')}</SheetDescription>
        </SheetHeader>
        <ReportForm course={course} exercise={exercise} />
      </SheetContent>
    </Sheet>
  );
}

type Sent = { state: 'not-yet' } | { state: 'sending' } | { state: 'sent' } | { state: 'failed'; problem: Problem };

/** Its state is gone with the sheet, so the next report starts empty. */
function ReportForm({ course, exercise }: Pick<ReportSheetProps, 'course' | 'exercise'>) {
  const { t } = useTranslation('shared');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [text, setText] = useState('');
  const [sent, setSent] = useState<Sent>({ state: 'not-yet' });
  const id = useId();

  async function sendReport(chosen: ReportReason): Promise<void> {
    setSent({ state: 'sending' });
    const answer = await coursesClient.report({
      courseId: course.id,
      request: { version: course.version, exercise: exercise?.id ?? null, reason: chosen, text: text.trim() === '' ? null : text, wantsAnswer: false },
    });
    setSent(answer.ok ? { state: 'sent' } : { state: 'failed', problem: answer.problem });
  }

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (reason !== null) void sendReport(reason);
  }

  if (sent.state === 'sent') {
    return (
      <output className={cn('mx-4 mt-2 flex items-center gap-3 rounded-xl p-4 text-sm', BOX.success)}>
        <CircleCheck aria-hidden="true" className={cn('size-5 shrink-0', INK.success)} />
        {t('reportSent')}
      </output>
    );
  }
  return (
    <form className="px-4 pb-6" onSubmit={submit}>
      {exercise !== null && <ReadExercises items={[exercise]} places={exercisePlaces(course.parts)} lang={course.lang} explainIn={course.explainIn} />}
      <fieldset className={exercise === null ? 'mt-2' : 'mt-6'}>
        <legend className="mb-2 text-sm font-semibold">{t('reportWhat')}</legend>
        <div className={cn('divide-y overflow-hidden', PANEL)}>
          {REPORT_REASONS.map((value) => (
            <ChoiceRow key={value} type="radio" name={`${id}reason`} value={value} checked={reason === value} onChange={() => setReason(value)}>
              {t(REASON_KEYS[value])}
            </ChoiceRow>
          ))}
        </div>
      </fieldset>
      <label htmlFor={`${id}text`} className="mt-6 mb-2 block text-sm font-semibold">
        {t('reportText')}
      </label>
      <Textarea id={`${id}text`} value={text} maxLength={COURSE_LIMITS.reportText} onChange={(event) => setText(event.target.value)} />
      {sent.state === 'failed' && (
        <FaultLine className="mt-4">{t(reportProblemKey(sent.problem))}</FaultLine>
      )}
      <Button type="submit" className={`mt-5 ${MAIN_BUTTON}`} disabled={reason === null} pending={sent.state === 'sending'}>
        {t('reportSend')}
      </Button>
      <p className="mt-3 text-xs text-muted-foreground">{t('reportNote')}</p>
    </form>
  );
}
