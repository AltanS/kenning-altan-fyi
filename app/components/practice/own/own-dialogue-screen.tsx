/** The dialogue of an own course: to read, to listen to, and to look a line up with a tap. */
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { inPlace } from '#app/components/own-course/in-place';
import { PANEL, SPLIT } from '#app/components/own-course/panel';
import { LangPill } from '#app/components/own-course/pill';
import { BOX } from '#app/components/own-course/tones';
import { DevicePageServices } from '#app/components/page/device-page-services';
import { ListenButton } from '#app/components/page/icon-button';
import { Button } from '#app/components/ui/button';
import { Switch } from '#app/components/ui/switch';
import { plain, type ExplainLang, type Lang } from '#app/lib/lang';
import type { OwnCourse } from '#app/lib/own-course/format';
import { cn } from '#app/lib/utils';
import { ExplainText } from '../text/explain-text';
import { InkedText } from '../text/target-text';
import { PageTitle } from '../ui/page-title';
import { CourseIsNotHere, NoCourse } from './no-course';
import { ownCoursePath } from './paths';
import { useOwnCourse } from './use-own-course';

type Dialogue = NonNullable<OwnCourse['dialogue']>;

interface LineProps {
  line: Dialogue['lines'][number];
  lang: Lang;
  explainIn: ExplainLang;
  isAllOpen: boolean;
}

function DialogueLine({ line: { who, text, meaning }, lang, explainIn, isAllOpen }: LineProps) {
  const [isTapped, setIsTapped] = useState(false);
  const meaningId = useId();
  const isOpen = isAllOpen || isTapped;
  return (
    <li className={cn('flex items-start justify-between gap-3 p-4 transition-colors', PANEL, isOpen && BOX.target)}>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={meaningId}
          disabled={isAllOpen}
          onClick={() => setIsTapped((was) => !was)}
          className="w-full rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span className="block text-xs font-semibold text-muted-foreground">{who}</span>
          <span lang={lang} className="block text-lg leading-8 wrap-anywhere">
            <InkedText text={text} />
          </span>
        </button>
        <p id={meaningId} lang={explainIn} hidden={!isOpen} className="text-[0.9375rem] text-muted-foreground">
          {meaning}
        </p>
      </div>
      <ListenButton text={plain(text)} lang={lang} />
    </li>
  );
}

function DialoguePage({ course, dialogue }: { course: OwnCourse; dialogue: Dialogue }) {
  const { t } = useTranslation(['own', 'course']);
  const [isAllOpen, setIsAllOpen] = useState(false);
  const switchId = useId();
  const hintId = useId();
  const { lang, explainIn } = course;
  return (
    <DevicePageServices>
      <PageTitle backTo={ownCoursePath(course.id)} backLabel={t('course:backCourse')} writtenIn={explainIn}>
        {dialogue.title}
      </PageTitle>
      <div className={cn('mt-4', SPLIT)}>
        {/* First on a phone, because the setting comes before the first line. */}
        <div className={cn('divide-y lg:sticky lg:top-6 lg:order-last', PANEL)}>
          <div className="p-4">
            <LangPill lang={lang} />
            <p lang={explainIn} className="mt-3 max-w-[60ch] text-[1.0625rem]">
              <ExplainText text={dialogue.setting} lang={lang} />
            </p>
          </div>
          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="min-w-0">
              <label htmlFor={switchId} className="cursor-pointer text-sm font-medium">
                {t('meanings')}
              </label>
              <p id={hintId} className="mt-0.5 text-xs text-muted-foreground">
                {t('meaningsHint')}
              </p>
            </div>
            <Switch id={switchId} aria-describedby={hintId} checked={isAllOpen} onCheckedChange={setIsAllOpen} className="relative after:absolute after:-inset-3.5" />
          </div>
        </div>
        <div>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
            {inPlace(dialogue.lines).map(({ at, entry }) => (
              <DialogueLine key={at} line={entry} lang={lang} explainIn={explainIn} isAllOpen={isAllOpen} />
            ))}
          </ul>
          <Button asChild variant="outline" className="mt-5 h-11 px-4">
            <Link to={ownCoursePath(course.id)}>{t('course:backCourse')}</Link>
          </Button>
        </div>
      </div>
    </DevicePageServices>
  );
}

export function OwnDialogueScreen({ courseId }: { courseId: string }) {
  const page = useOwnCourse(courseId);
  const course = page?.state === 'here' ? page.own.course : null;
  const dialogue = course?.dialogue ?? null;
  return (
    <div className="mx-auto w-full max-w-5xl">
      {page?.state !== 'here' && <CourseIsNotHere page={page} />}
      {course !== null && dialogue === null && <NoCourse isUnreadable={false} />}
      {course !== null && dialogue !== null && <DialoguePage course={course} dialogue={dialogue} />}
    </div>
  );
}
