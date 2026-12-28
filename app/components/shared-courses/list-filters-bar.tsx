import { useId, type ReactNode } from 'react';
import { Check, Languages, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { PANEL } from '#app/components/own-course/panel';
import { languageName } from '#app/components/practice/text/language-name';
import { Button } from '#app/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#app/components/ui/select';
import { EXPLAIN_LANGS, LANGS, type Lang } from '#app/lib/lang';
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

/** A choice that takes one tap. The check mark says it too, not only the colour. */
function Chip({ icon: Icon, isOn, onClick, children }: { icon?: LucideIcon; isOn: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button
      type="button"
      variant="outline"
      aria-pressed={isOn}
      className="h-11 rounded-full px-4 aria-pressed:border-target-border aria-pressed:bg-target-subtle aria-pressed:text-target"
      onClick={onClick}
    >
      {isOn && <Check aria-hidden="true" />}
      {!isOn && Icon !== undefined && <Icon aria-hidden="true" />}
      {children}
    </Button>
  );
}

export interface FiltersBarProps {
  query: CourseQuery;
  /** The language that the reader learns now. */
  learning: Lang | null;
  onChange: (name: FilterName, value: string) => void;
}

export function FiltersBar({ query, learning, onChange }: FiltersBarProps) {
  const { t, i18n } = useTranslation('shared');
  const nameOf = (code: (typeof LANGS)[number]): Option => ({ value: code, label: languageName(code, i18n.language) });
  return (
    <div className={cn('mt-5 grid gap-4 p-4 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-end lg:gap-6', PANEL)}>
      {learning !== null && (
        <fieldset aria-label={t('filterLanguage')} className="flex min-w-0 flex-wrap gap-2">
          <Chip icon={Languages} isOn={query.lang === learning} onClick={() => onChange('lang', learning)}>
            {languageName(learning, i18n.language)}
          </Chip>
          <Chip isOn={query.lang === undefined} onClick={() => onChange('lang', ALL)}>
            {t('anyLanguage')}
          </Chip>
        </fieldset>
      )}
      <div className={cn('grid grid-cols-2 gap-3 sm:grid-cols-3', learning === null && 'lg:col-span-2')}>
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
    </div>
  );
}
