/** The shape of the course: its language, the language of the explanations, the level and, when it was asked for, the length. */
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { languageName } from '#app/components/practice/text/language-name';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#app/components/ui/select';
import { EXPLAIN_LANGS, LANGS } from '#app/lib/lang';
import { LEVELS } from '#app/lib/own-course/format';
import type { CourseWish } from '#app/lib/own-course/prompts';
import type { MakerSize } from '#app/lib/own-course/run';
import { wishDraft } from '#app/lib/own-course/wish-draft';
import { cn } from '#app/lib/utils';
import { Panel } from './panel';

const LEVEL_TEXT = { A1: 'levelA1', A2: 'levelA2', B1: 'levelB1', B2: 'levelB2', C1: 'levelC1' } as const;
const NO_LEVEL = 'none';

interface ChoiceProps {
  label: string;
  hint?: string;
  value: string;
  options: readonly { value: string; label: string }[];
  className?: string;
  onChange: (value: string) => void;
}

function Choice({ label, hint, value, options, className, onChange }: ChoiceProps) {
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
          aria-describedby={hint === undefined ? undefined : hintId}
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
  /** null: nobody asked for a length, so there is no field for it. */
  size: MakerSize | null;
}

export function WishRows({ wish, size }: WishRowsProps) {
  const { t, i18n } = useTranslation('own');
  const languages = (langs: readonly CourseWish['lang'][]) => langs.map((lang) => ({ value: lang, label: languageName(lang, i18n.language) }));
  return (
    <Panel title={t('shape')}>
      {/* The two languages are short words and share a line on a phone too. */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 p-4">
        <Choice
          label={t('language')}
          value={wish.lang}
          options={languages(LANGS)}
          onChange={(value) => wishDraft.change({ lang: LANGS.find((lang) => lang === value) ?? null })}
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
    </Panel>
  );
}
