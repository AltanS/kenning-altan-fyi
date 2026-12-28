import { useId, useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { CourseClaims } from '#app/components/own-course/course-claims';
import { ReadCourse } from '#app/components/own-course/course-reader';
import { FaultLine } from '#app/components/own-course/fault-line';
import { inPlace } from '#app/components/own-course/in-place';
import { Panel, PANEL } from '#app/components/own-course/panel';
import { ExplainText } from '#app/components/practice/text/explain-text';
import { TextButton } from '#app/components/practice/ui/text-link';
import { toExplainLang } from '#app/components/practice/learner/learner-setup';
import { Button } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import { parsePublicName, PUBLIC_NAME_MAX_CHARS } from '#app/lib/authorship/public-name';
import type { OwnCourse } from '#app/lib/own-course/format';
import { COURSE_LICENCE } from '#app/lib/shared-courses/contract';
import { courseCounts } from '#app/lib/shared-courses/course-facts';
import { sendCourse, type SendOutcome } from '#app/lib/shared-courses/send-course';
import { cn } from '#app/lib/utils';
import { AccountWays } from './account-ways';
import { ChoiceRow } from './choice-row';
import { MAIN_BUTTON } from './parts';
import { ShareError } from './share-error';

export interface ShareFormProps {
  course: OwnCourse;
  userId: number;
  lastName: string | null;
  onSent: () => void;
}

export function ShareForm({ course, userId, lastName, onSent }: ShareFormProps) {
  const { t, i18n } = useTranslation('shared');
  const [name, setName] = useState(lastName ?? '');
  const [hasAgreed, setHasAgreed] = useState(false);
  const [isOwnWork, setIsOwnWork] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [outcome, setOutcome] = useState<Exclude<SendOutcome, { kind: 'waiting' }> | null>(null);
  const id = useId();
  const { parts, items, talks } = courseCounts(course);
  const isReady = hasAgreed && isOwnWork;
  const isNameFault = outcome?.kind === 'problem' && (outcome.problem === 'invalid-name' || outcome.problem === 'name-taken');

  async function send(): Promise<void> {
    setIsBusy(true);
    setOutcome(null);
    const sent = await sendCourse({ userId, course, licenceId: COURSE_LICENCE.id, name, parseName: parsePublicName });
    setIsBusy(false);
    if (sent.kind === 'waiting') {
      onSent();
      return;
    }
    setOutcome(sent);
  }

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (isReady) void send();
  }

  if (outcome?.kind === 'problem' && outcome.problem === 'signed-out') return <AccountWays />;
  return (
    <form className="px-4 pb-6" onSubmit={submit} noValidate>
      <Panel title={t('shareSent')} className="mt-2">
        <ul className="grid gap-1.5 px-4 pt-3 text-sm">
          <li>{t('shareSentCourse')}</li>
          <li className="tabular-nums">{t('shareSentParts', { parts, items, count: talks })}</li>
          <li>{t('shareSentModels')}</li>
        </ul>
        <WordForWord course={course} />
      </Panel>
      <Panel title={t('shareKept')} className="mt-3">
        <p className="px-4 py-3 text-sm">{t('shareKeptList')}</p>
      </Panel>
      <div className="mt-6">
        <label htmlFor={`${id}name`} className="mb-2 block text-sm font-semibold">
          {t('shareName')}
        </label>
        <Input id={`${id}name`} className="h-11" value={name} maxLength={PUBLIC_NAME_MAX_CHARS} autoComplete="nickname" aria-describedby={`${id}hint`} aria-invalid={isNameFault} onChange={(event) => setName(event.target.value)} />
        <p id={`${id}hint`} className="mt-2 text-xs text-muted-foreground">
          {t('shareNameHint')}
        </p>
      </div>
      <div className={cn('mt-6 divide-y overflow-hidden', PANEL)}>
        <ChoiceRow type="checkbox" checked={hasAgreed} onChange={(event) => setHasAgreed(event.target.checked)}>
          {COURSE_LICENCE.text[toExplainLang(i18n.language)]}
        </ChoiceRow>
        <ChoiceRow type="checkbox" checked={isOwnWork} onChange={(event) => setIsOwnWork(event.target.checked)}>
          {t('shareOwnWork')}
        </ChoiceRow>
      </div>
      {/* Outside the label, or a tap on it would tick the box. */}
      <a href={COURSE_LICENCE.deed[toExplainLang(i18n.language)]} target="_blank" rel="noreferrer" className="mt-1 flex min-h-11 w-fit items-center text-sm underline underline-offset-4 hover:no-underline">
        {t('shareDeed')}
      </a>
      {outcome !== null && (
        <FaultLine>
          <ShareError outcome={outcome} />
        </FaultLine>
      )}
      <Button type="submit" className={`mt-4 ${MAIN_BUTTON}`} disabled={!isReady} pending={isBusy}>
        {t('shareSend')}
      </Button>
      {!isReady && <p className="mt-2 text-sm">{t('shareTickBoth')}</p>}
      <p className="mt-3 text-xs text-muted-foreground">{t('shareBack')}</p>
    </form>
  );
}

/** Every text of the course, as it leaves the device. */
function WordForWord({ course }: { course: OwnCourse }) {
  const { t } = useTranslation(['shared', 'own']);
  const [isOpen, setIsOpen] = useState(false);
  const Chevron = isOpen ? ChevronUp : ChevronDown;
  return (
    <>
      <div className="px-4 py-1">
        <TextButton aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
          <Chevron aria-hidden="true" />
          {t('shareRead')}
        </TextButton>
      </div>
      {isOpen && (
        <div className="border-t p-4 wrap-anywhere">
          <p className="font-semibold">{course.title}</p>
          <p className="mt-1 text-sm">
            <ExplainText text={course.goal} lang={course.lang} />
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{course.name}</p>
          <ul className="mt-1 text-sm">
            {inPlace(course.assumes).map(({ at, entry }) => (
              <li key={at}>
                <ExplainText text={entry} lang={course.lang} />
              </li>
            ))}
          </ul>
          {course.notHere !== '' && (
            <p className="mt-2 text-sm">
              {t('own:notHereTitle')}: <ExplainText text={course.notHere} lang={course.lang} />
            </p>
          )}
          {course.tags.length > 0 && (
            <p className="mt-2 text-sm">
              {t('own:tags')}: {course.tags.join(', ')}
            </p>
          )}
          <div className="mt-4">
            <CourseClaims course={course} isMadeHere readBy={null} rough={course.rough} />
          </div>
          <ReadCourse course={course} />
        </div>
      )}
    </>
  );
}
