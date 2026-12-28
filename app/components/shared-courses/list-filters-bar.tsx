import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { PANEL } from '#app/components/own-course/panel';
import { languageName } from '#app/components/practice/text/language-name';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#app/components/ui/select';
import { EXPLAIN_LANGS, LANGS } from '#app/lib/lang';
import { LEVELS } from '#app/lib/own-course/format';
import type { CourseQuery } from '#app/lib/shared-courses/contract';
import { ALL } from '#app/lib/shared-courses/list-filters';
import { cn } from '#app/lib/utils';

export type FilterName = 'lang' | 'level' | 'explainIn';

interface Option {
  value: string;
  label: string;
}

function Filter({ label, value, options, onChange, className }: { label: string; value: string; options: Option[]; onChange: (value: string) => void; className?: string }) {
  const labelId = useId();
  return (
    <div className={cn('grid min-w-0 gap-1', className)}>
      <span id={labelId} className="text-xs text-muted-foreground">
        {label}
      </span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-labelledby={labelId} className="w-full min-w-0 bg-background data-[size=default]:h-11">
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
    </div>
  );
}

export function FiltersBar({ query, onChange }: { query: CourseQuery; onChange: (name: FilterName, value: string) => void }) {
  const { t, i18n } = useTranslation('shared');
  const nameOf = (code: (typeof LANGS)[number]): Option => ({ value: code, label: languageName(code, i18n.language) });
  return (
    <div className={cn('mt-5 grid grid-cols-2 gap-3 p-3 sm:grid-cols-3 sm:p-4', PANEL)}>
      <Filter
        className="col-span-2 sm:col-span-1"
        label={t('filterLanguage')}
        value={query.lang ?? ALL}
        options={[{ value: ALL, label: t('anyLanguage') }, ...LANGS.map(nameOf)]}
        onChange={(value) => onChange('lang', value)}
      />
      <Filter
        label={t('filterLevel')}
        value={query.level ?? ALL}
        options={[{ value: ALL, label: t('anyLevel') }, ...LEVELS.map((level) => ({ value: level, label: level }))]}
        onChange={(value) => onChange('level', value)}
      />
      <Filter
        label={t('filterExplain')}
        value={query.explainIn ?? ALL}
        options={[{ value: ALL, label: t('anyExplain') }, ...EXPLAIN_LANGS.map(nameOf)]}
        onChange={(value) => onChange('explainIn', value)}
      />
    </div>
  );
}
