/** Grammar: every rule of the course, found by its name, and the learner's own courses beside it. */
import { useId, useRef, useState } from 'react';
import { Info, PenLine, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import type { Lang } from '#app/lib/lang';
import { newCourseAddress } from '#app/lib/own-course/addresses';
import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { OwnCourseRows } from '../plan/more-courses';
import { languageName } from '../text/language-name';
import { FOCAL_PANEL, Panel } from '../ui/panel';
import { RuledLines } from '../ui/ruled';
import { checkClaim } from './check-claim';
import { CourseNotice } from './course-notice';
import { findUnits } from './find-units';
import type { UnitRow } from './unit-states';
import { UnitTile } from './unit-tile';
import { useUnits } from './use-course';

/** The own courses that fit beside the search. The rest is under "Talk & Courses". */
const OWN_SHOWN = 3;

/** The units of one level after the other, in the order of the course. */
function byLevel(rows: readonly UnitRow[]): [level: string, rows: UnitRow[]][] {
  const levels = new Map<string, UnitRow[]>();
  for (const row of rows) levels.set(row.unit.level, [...(levels.get(row.unit.level) ?? []), row]);
  return [...levels];
}

interface FilterProps {
  query: string;
  onQuery: (query: string) => void;
  /** How many units are shown for it. */
  count: number;
}

/** What is typed here stays on the page. It goes into no address and no log. */
function TopicFilter({ query, onQuery, count }: FilterProps) {
  const { t } = useTranslation('course');
  const id = useId();
  const fieldRef = useRef<HTMLInputElement>(null);
  const isEmpty = query.trim() === '';
  const clear = (): void => {
    onQuery('');
    fieldRef.current?.focus();
  };
  return (
    <div className="mt-5">
      <label htmlFor={id} className="sr-only">
        {t('filterLabel')}
      </label>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={fieldRef}
          id={id}
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          value={query}
          placeholder={t('filterPlaceholder')}
          onChange={(event) => onQuery(event.target.value)}
          className={cn(
            'h-12 border-border-strong bg-card pl-10.5 text-base text-ellipsis placeholder:text-sm md:text-base',
            // The button to clear it needs room only when it is there.
            isEmpty ? 'pr-3' : 'pr-12',
          )}
        />
        {!isEmpty && (
          <Button
            type="button"
            variant="ghost"
            aria-label={t('filterClear')}
            className="absolute top-1/2 right-0.5 size-11 -translate-y-1/2 px-0"
            onClick={clear}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      <output className="mt-2 block text-sm text-muted-foreground tabular-nums empty:hidden">
        {!isEmpty && count > 0 && t('filterFound', { count })}
      </output>
    </div>
  );
}

function NoUnitFound({ query, lang }: { query: string; lang: Lang }) {
  const { t } = useTranslation('course');
  return (
    <Panel title={t('filterNone')}>
      <p className="text-sm text-muted-foreground">{t('filterNoneBody')}</p>
      <Button asChild variant="outline" className="mt-4 h-11 px-4 max-sm:w-full">
        {/* The wish stands behind the "#", which no browser sends to a server. */}
        <Link to={newCourseAddress({ wish: query.trim(), lang })}>
          <PenLine aria-hidden="true" />
          {t('makeOnThis')}
        </Link>
      </Button>
    </Panel>
  );
}

function Levels({ rows, lang, explainIn }: { rows: readonly UnitRow[] } & Pick<LearnerSetup, 'explainIn'> & { lang: Lang }) {
  const { t } = useTranslation('course');
  const { t: tPractice } = useTranslation('practice');
  return byLevel(rows).map(([level, units]) => (
    <Panel
      key={level}
      title={t('level', { level })}
      badge={
        <span className="text-xs font-semibold text-muted-foreground tabular-nums">
          {tPractice('unitCount', { count: units.length })}
        </span>
      }
    >
      <ol className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {units.map((row) => (
          <UnitTile key={row.unit.id} row={row} lang={lang} explainIn={explainIn} />
        ))}
      </ol>
    </Panel>
  ));
}

/** The learner's own courses in this language, and the way to a rule that ours does not have. */
function OwnGrammar({ lang }: { lang: Lang }) {
  const { t } = useTranslation('course');
  const { t: tOwn } = useTranslation('own');
  const { t: tPractice } = useTranslation('practice');
  return (
    <Panel title={tPractice('customHeading')} className="flex h-full flex-col">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <OwnCourseRows lang={lang} limit={OWN_SHOWN} />
        <div>
          <p className="font-semibold">{t('makeOther')}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{tOwn('makeBody')}</p>
        </div>
      </div>
      <Button asChild variant="outline" className="mt-4 h-11 w-full lg:mt-auto">
        <Link to={newCourseAddress({ lang })}>
          <PenLine aria-hidden="true" />
          {tOwn('make')}
        </Link>
      </Button>
    </Panel>
  );
}

export interface GrammarSectionProps {
  content: LanguageContent;
  setup: LearnerSetup;
  onReload: () => void;
}

export function GrammarSection({ content, setup, onReload }: GrammarSectionProps) {
  const { t, i18n } = useTranslation('course');
  const [query, setQuery] = useState('');
  const rows = useUnits(content, setup);
  if (rows === null) return <RuledLines />;
  const { lang } = content;
  const isReady = content.course.state === 'ready';
  const found = findUnits(rows, { query, nameOf: (key) => t(key) });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.9fr)] lg:gap-6">
      <section className={cn(FOCAL_PANEL, 'min-w-0')}>
        <h2 className="font-display text-[1.75rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
          {t('grammarTitle', { language: languageName(lang, i18n.language) })}
        </h2>
        {!isReady && (
          <div className="mt-5">
            <CourseNotice content={content} onReload={onReload} />
          </div>
        )}
        {isReady && (
          <>
            <p className="mt-2 max-w-[60ch] text-muted-foreground tabular-nums">{t('intro', { count: rows.length })}</p>
            <TopicFilter query={query} onQuery={setQuery} count={found.length} />
            <p className="mt-4 flex max-w-[70ch] items-start gap-2 text-xs text-muted-foreground">
              <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              <span className="min-w-0">{t(checkClaim(rows.map(({ unit }) => unit)))}</span>
            </p>
          </>
        )}
      </section>
      {isReady && (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 lg:col-span-2 lg:row-start-2 lg:gap-6">
          {found.length === 0 ?
            <NoUnitFound query={query} lang={lang} />
          : <Levels rows={found} lang={lang} explainIn={setup.explainIn} />}
        </div>
      )}
      <div className="min-w-0 lg:col-start-2 lg:row-start-1">
        <OwnGrammar lang={lang} />
      </div>
    </div>
  );
}
