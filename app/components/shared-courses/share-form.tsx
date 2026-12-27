import { useId, useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { CourseClaims } from '#app/components/own-course/course-claims';
import { ReadCourse } from '#app/components/own-course/course-reader';
import { inPlace } from '#app/components/own-course/in-place';
import { ExplainText } from '#app/components/practice/text/explain-text';
import { Section } from '#app/components/practice/ui/section';
import { TextButton } from '#app/components/practice/ui/text-link';
import { toExplainLang } from '#app/components/practice/learner/learner-setup';
import { Button } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import { parsePublicName, PUBLIC_NAME_MAX_CHARS } from '#app/lib/authorship/public-name';
import type { OwnCourse } from '#app/lib/own-course/format';
import { COURSE_LICENCE } from '#app/lib/shared-courses/contract';
import { courseCounts } from '#app/lib/shared-courses/course-facts';
import { sendCourse, type SendOutcome } from '#app/lib/shared-courses/send-course';
import { MAIN_BUTTON, Ruled, RuledItem } from './parts';
import { AccountWays } from './account-ways';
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
    if (hasAgreed && isOwnWork) void send();
  }

  if (outcome?.kind === 'problem' && outcome.problem === 'signed-out') return <AccountWays />;
  return (
    <form className="px-4 pb-6" onSubmit={submit} noValidate>
      <Section title={t('shareSent')} className="mt-4">
        <Ruled>
          <RuledItem>{t('shareSentCourse')}</RuledItem>
          <RuledItem>{t('shareSentParts', { parts, items, count: talks })}</RuledItem>
          <RuledItem>{t('shareSentModels')}</RuledItem>
        </Ruled>
        <WordForWord course={course} />
      </Section>
      <Section title={t('shareKept')}>
        <Ruled>
          <RuledItem>{t('shareKeptList')}</RuledItem>
        </Ruled>
      </Section>
      <div className="mt-8 border-b pb-4">
        <label htmlFor={`${id}name`} className="mb-2 block text-sm font-semibold">
          {t('shareName')}
        </label>
        <Input id={`${id}name`} className="h-11" value={name} maxLength={PUBLIC_NAME_MAX_CHARS} autoComplete="nickname" aria-describedby={`${id}hint`} onChange={(event) => setName(event.target.value)} />
        <p id={`${id}hint`} className="mt-2 text-xs text-muted-foreground">
          {t('shareNameHint')}
        </p>
      </div>
      <Yes isChecked={hasAgreed} onChange={setHasAgreed} text={COURSE_LICENCE.text[toExplainLang(i18n.language)]} />
      {/* Outside the label, or a tap on it would tick the box. */}
      <a href={COURSE_LICENCE.deed[toExplainLang(i18n.language)]} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline">
        {t('shareDeed')}
      </a>
      <Yes isChecked={isOwnWork} onChange={setIsOwnWork} text={t('shareOwnWork')} />
      {outcome !== null && (
        <p className="mt-4 grid grid-cols-[1.25rem_1fr] gap-x-2 text-sm" role="alert">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 text-warning" />
          <ShareError outcome={outcome} />
        </p>
      )}
      <Button type="submit" className={`mt-5 ${MAIN_BUTTON}`} disabled={!hasAgreed || !isOwnWork} pending={isBusy}>
        {t('shareSend')}
      </Button>
      <p className="mt-3 text-xs text-muted-foreground">{t('shareBack')}</p>
    </form>
  );
}

/** Something the author says yes to before the course is sent. */
function Yes({ isChecked, onChange, text }: { isChecked: boolean; onChange: (isChecked: boolean) => void; text: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 border-b py-3 text-sm">
      <input type="checkbox" checked={isChecked} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 size-4.5 shrink-0 accent-primary" />
      <span>{text}</span>
    </label>
  );
}

/** Every text of the course, as it leaves the device. */
function WordForWord({ course }: { course: OwnCourse }) {
  const { t } = useTranslation(['shared', 'own']);
  const [isOpen, setIsOpen] = useState(false);
  const Chevron = isOpen ? ChevronUp : ChevronDown;
  return (
    <>
      <TextButton aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        <Chevron aria-hidden="true" />
        {t('shareRead')}
      </TextButton>
      {isOpen && (
        <div className="border-y py-3 wrap-anywhere">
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
          <CourseClaims course={course} isMadeHere readBy={null} rough={course.rough} />
          <ReadCourse course={course} />
        </div>
      )}
    </>
  );
}
