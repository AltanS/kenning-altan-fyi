/** Language, level and the language of the explanations. */
import { useTranslation } from 'react-i18next';

import { languageName } from '#app/components/practice/text/language-name';
import { SettingsRow } from '#app/components/settings/row';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#app/components/ui/select';
import { EXPLAIN_LANGS, LANGS } from '#app/lib/lang';
import { LEVELS } from '#app/lib/own-course/format';
import type { CourseWish } from '#app/lib/own-course/prompts';
import type { MakerSize } from '#app/lib/own-course/run';
import { wishDraft } from '#app/lib/own-course/wish-draft';

const LEVEL_TEXT = { A1: 'levelA1', A2: 'levelA2', B1: 'levelB1', B2: 'levelB2', C1: 'levelC1' } as const;
const NO_LEVEL = 'none';

function Choice({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const labelId = `wish-${label}`;
  return (
    <div className="border-b">
      <SettingsRow label={label} hint={hint} labelId={labelId}>
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger aria-labelledby={labelId} className="w-52 data-[size=default]:h-11">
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
      </SettingsRow>
    </div>
  );
}

export interface WishRowsProps {
  wish: CourseWish;
  /** null: nobody asked for a length, so there is no row for it. */
  size: MakerSize | null;
}

export function WishRows({ wish, size }: WishRowsProps) {
  const { t, i18n } = useTranslation('own');
  const languages = (langs: readonly CourseWish['lang'][]) => langs.map((lang) => ({ value: lang, label: languageName(lang, i18n.language) }));
  return (
    <div className="mt-4 border-t">
      <Choice
        label={t('language')}
        value={wish.lang}
        options={languages(LANGS)}
        onChange={(value) => wishDraft.change({ lang: LANGS.find((lang) => lang === value) ?? null })}
      />
      <Choice
        label={t('level')}
        hint={wish.level === null ? t('levelHint') : undefined}
        value={wish.level ?? NO_LEVEL}
        options={[{ value: NO_LEVEL, label: t('levelNone') }, ...LEVELS.map((level) => ({ value: level, label: t(LEVEL_TEXT[level]) }))]}
        onChange={(value) => wishDraft.change({ level: LEVELS.find((level) => level === value) ?? null })}
      />
      <Choice
        label={t('explainIn')}
        value={wish.explainIn}
        options={languages(EXPLAIN_LANGS.filter((lang) => lang !== wish.lang))}
        onChange={(value) => wishDraft.change({ explainIn: EXPLAIN_LANGS.find((lang) => lang === value) ?? null })}
      />
      {size !== null && (
        <Choice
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
  );
}
