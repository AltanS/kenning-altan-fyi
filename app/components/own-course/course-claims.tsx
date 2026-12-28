/**
 * Who wrote a course, what was checked and who read it: one list, the same everywhere. It comes from what the course
 * says about itself, except for the reader of it and the mark for rough words.
 */
import { CircleCheck, Info, Sparkles, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { languageName } from '#app/components/practice/text/language-name';
import type { OwnCourse } from '#app/lib/own-course/format';
import { solvedWords, writtenWords } from '#app/components/shared-courses/writer-words';
import { courseCounts } from '#app/lib/shared-courses/course-facts';
import { formatDay } from '#app/lib/shared-courses/format-day';
import { cn } from '#app/lib/utils';
import { Panel } from './panel';
import { BOX, INK, type Tone } from './tones';

export interface CourseClaimsProps {
  course: OwnCourse;
  /** This device made it. What any other course says about its writer is only its own word. */
  isMadeHere: boolean;
  /**
   * The fluent person who read this version, or null when nobody has. For a shared course it is the server's word, not
   * the file's. Without it nothing is said, because this device does not know.
   */
  readBy?: string | null;
  /** Has rough words. For a shared course it is the server's word too, where the owner can add the mark. */
  rough: boolean;
}

type ClaimKind = 'written' | 'checked' | 'note' | 'caution';

interface Claim {
  kind: ClaimKind;
  /** null: there is nothing to say. */
  text: string | null;
}

/** What was checked is a quiet line. Who wrote it, and what can be wrong with it, stands in a box. */
const LOOKS = {
  written: { icon: Sparkles, tone: 'hint', className: cn('rounded-lg px-3 py-2.5', BOX.hint) },
  checked: { icon: CircleCheck, tone: 'success', className: 'text-muted-foreground' },
  note: { icon: Info, tone: 'neutral', className: '' },
  caution: { icon: TriangleAlert, tone: 'miss', className: cn('rounded-lg px-3 py-2.5', BOX.miss) },
} as const satisfies Record<ClaimKind, { icon: LucideIcon; tone: Tone; className: string }>;

/** The places of the parts that hold exercises whose check did not finish, as the learner counts them. */
function unfinishedParts({ parts, checked }: OwnCourse): string[] {
  return parts.flatMap(({ id }, at) => (checked.unfinished.includes(id) ? [String(at + 1)] : []));
}

export function CourseClaims({ course, isMadeHere, readBy, rough }: CourseClaimsProps) {
  const { t, i18n } = useTranslation(['own', 'tutor']);
  const { madeBy, checked, lang } = course;
  const unfinished = unfinishedParts(course);
  const day = formatDay(madeBy.day, { uiLanguage: i18n.language, withYear: true });
  const writer = madeBy.advanced;
  const solver = checked.checks.includes('solved') ? madeBy.fast : null;

  const claims: Claim[] = [
    // A pasted answer, a file and a course by others can claim any model, so that is called a claim.
    { kind: 'written', text: writtenWords({ writer, day, isClaim: !isMadeHere || madeBy.how !== 'run' }, t) },
    { kind: 'checked', text: checked.checks.includes('code') ? t('checkedByCode') : null },
    solver === null
      ? { kind: 'note', text: t('noSecondModel') }
      : { kind: 'checked', text: solvedWords({ writer, solver, solved: checked.solvedBlind, total: courseCounts(course).items }, t) },
    { kind: 'checked', text: checked.checks.includes('wrong-answers') ? t('checkedWrong') : null },
    { kind: 'checked', text: checked.checks.includes('read') ? t('checkedRead') : null },
    { kind: 'checked', text: checked.changed > 0 ? t('stepChanged', { changed: checked.changed }) : null },
    { kind: 'note', text: checked.keptAgainst > 0 ? t('keptAgainst', { count: checked.keptAgainst }) : null },
    {
      kind: 'caution',
      text: unfinished.length > 0 ? t('unfinished', { count: unfinished.length, parts: new Intl.ListFormat(i18n.language).format(unfinished) }) : null,
    },
    { kind: 'note', text: readBy === null ? t('readByNobody') : null },
    { kind: 'checked', text: readBy ? t('readBy', { name: readBy, language: languageName(lang, i18n.language) }) : null },
    { kind: 'note', text: rough ? t('rough') : null },
  ];
  return (
    <ul className="grid max-w-[60ch] gap-2 text-sm">
      {claims.map(({ kind, text }) => {
        if (text === null) return null;
        const { icon: Icon, tone, className } = LOOKS[kind];
        return (
          <li key={text} className={cn('flex gap-2.5', className)}>
            <Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', INK[tone])} />
            <span className="min-w-0 break-words">{text}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** The same list in a box of its own, for the page of a course. */
export function CourseClaimsPanel(props: CourseClaimsProps) {
  const { t } = useTranslation('own');
  return (
    <Panel title={t('claimsTitle')}>
      <div className="p-4">
        <CourseClaims {...props} />
      </div>
    </Panel>
  );
}
