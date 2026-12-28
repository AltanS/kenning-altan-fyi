/** The shape of the course: its language, the language of the explanations, the level and, when it was asked for, the length. */
import { useId } from 'react';
import { Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { languageName } from '#app/components/practice/text/language-name';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#app/components/ui/select';
import { EXPLAIN_LANGS, LANGS, type Lang } from '#app/lib/lang';
import { LEVELS } from '#app/lib/own-course/format';
import type { CourseWish } from '#app/lib/own-course/prompts';
import { wishDraft, type WishDraft } from '#app/lib/own-course/wish-draft';
import { cn } from '#app/lib/utils';
import { Pill } from './pill';
import { isLearning, langChoice } from './wish';

const LEVEL_TEXT = { A1: 'levelA1', A2: 'levelA2', B1: 'levelB1', B2: 'levelB2', C1: 'levelC1' } as const;
const NO_LEVEL = 'none';

interface ChoiceProps {
  label: string;
  hint?: string;
  /** The id of a sentence elsewhere that belongs to the choice too. */
  describedBy?: string;
  value: string;
  options: readonly { value: string; label: string }[];
  className?: string;
  onChange: (value: string) => void;
}

function Choice({ label, hint, describedBy, value, options, className, onChange }: ChoiceProps) {
  const id = useId();
  const [labelId, hintId] = [`${id}label`, `${id}hint`];
  return (
    <div className={cn('grid min-w-0 content-start gap-1.5', className)}>
      <span id={labelId} className="text-sm">
        {label}
      </span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          aria-labelledby={labelId}
          aria-describedby={hint === undefined ? describedBy : hintId}
          className="w-full min-w-0 bg-background data-[size=default]:h-11"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} className="min-h-11">
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint !== undefined && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

export interface WishRowsProps {
  wish: CourseWish;
  draft: Pick<WishDraft, 'lang' | 'size'>;
  /** The language that the learner learns now, all over the app. null: none was picked yet. */
  learning: Lang | null;
}

export function WishRows({ wish, draft, learning }: WishRowsProps) {
  const { t, i18n } = useTranslation('own');
  const followsId = useId();
  const languages = (langs: readonly CourseWish['lang'][]) => langs.map((lang) => ({ value: lang, label: languageName(lang, i18n.language) }));
  const isFollowing = isLearning(draft, learning);
  const { size } = draft;
  return (
    <section>
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <h3 className="text-sm font-semibold">{t('shape')}</h3>
        {isFollowing && (
          <span id={followsId}>
            <Pill tone="target" icon={Languages}>
              {t('followsLearning')}
            </Pill>
          </span>
        )}
      </div>
      {/* The two languages are short words and share a line on a phone too. */}
      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-4">
        <Choice
          label={t('language')}
          describedBy={isFollowing ? followsId : undefined}
          value={wish.lang}
          options={languages(LANGS)}
          onChange={(value) => wishDraft.change({ lang: langChoice(LANGS.find((lang) => lang === value) ?? null, learning) })}
        />
        <Choice
          label={t('explainIn')}
          value={wish.explainIn}
          options={languages(EXPLAIN_LANGS.filter((lang) => lang !== wish.lang))}
          onChange={(value) => wishDraft.change({ explainIn: EXPLAIN_LANGS.find((lang) => lang === value) ?? null })}
        />
        <Choice
          className={cn('col-span-2', size !== null && 'sm:col-span-1')}
          label={t('level')}
          hint={wish.level === null ? t('levelHint') : undefined}
          value={wish.level ?? NO_LEVEL}
          options={[{ value: NO_LEVEL, label: t('levelNone') }, ...LEVELS.map((level) => ({ value: level, label: t(LEVEL_TEXT[level]) }))]}
          onChange={(value) => wishDraft.change({ level: LEVELS.find((level) => level === value) ?? null })}
        />
        {size !== null && (
          <Choice
            className="col-span-2 sm:col-span-1"
            label={t('size')}
            value={size}
            options={[
              { value: 'lesson', label: t('sizeLesson') },
              { value: 'course', label: t('sizeCourse') },
            ]}
            onChange={(value) => wishDraft.change({ size: value === 'lesson' ? 'lesson' : 'course' })}
          />
        )}
      </div>
    </section>
  );
}
