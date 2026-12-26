import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { MetaFunction } from 'react-router';

import { documentTitle, metaLanguage, metaTitle } from '#app/i18n/meta-title';
import { COURSE_LICENCE } from '#app/lib/shared-courses/contract';
import { SOURCE_CREDITS, type SourceCredit } from '#app/lib/source-credits';

/**
 * Who made what Kenning shows and runs, and under which licence. Some of the
 * licences ask for this page, so it answers everybody and needs no database.
 */
export const meta: MetaFunction = ({ matches }) => {
  const language = metaLanguage(matches);
  return [
    { title: documentTitle(language, 'legal:meta.sourcesTitle') },
    { name: 'description', content: metaTitle(language, 'legal:meta.sourcesDescription') },
  ];
};

function ExternalLink({ url, children }: { url: string; children: ReactNode }) {
  return (
    <a href={url} rel="noreferrer" target="_blank" className="text-brand-ink underline-offset-2 underline">
      {children}
    </a>
  );
}

/** One labelled line, or several under one label. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-x-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      {/* `anywhere` lets a long URL break at 360px. The dd must also be allowed
          to shrink below its content or the wrap never triggers. */}
      <dd className="flex min-w-0 flex-col [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function SourceCard({ source: { id, credits, licences, websites } }: { source: SourceCredit }) {
  const { t } = useTranslation('legal');
  return (
    // `scroll-mt-24` keeps the title clear of the sticky header after a jump to the anchor.
    <section id={id} className="scroll-mt-24 rounded-lg border bg-card p-4 shadow-sm">
      <h2 className="font-display text-base font-semibold">{t(`sources.${id}.title`)}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t(`sources.${id}.body`)}</p>
      <dl className="mt-3 space-y-1">
        <Field label={t('sources.creditLabel')}>
          {credits.map((credit) => (
            <span key={credit}>{credit}</span>
          ))}
        </Field>
        <Field label={t('sources.licenceLabel')}>
          {licences.map(({ name, url }) => (
            <ExternalLink key={name} url={url}>
              {name}
            </ExternalLink>
          ))}
        </Field>
        <Field label={t('sources.websiteLabel')}>
          {websites.map((url) => (
            <ExternalLink key={url} url={url}>
              {url}
            </ExternalLink>
          ))}
        </Field>
      </dl>
    </section>
  );
}

/** Who writes the courses of the learners. No credit of ours fits: each of them says its writer and its licence itself. */
export function LearnerCourses({ isSharingOpen }: { isSharingOpen: boolean }) {
  const { t } = useTranslation('legal');
  return (
    <section id="learnerCourses" className="scroll-mt-24 rounded-lg border bg-card p-4 shadow-sm">
      <h2 className="font-display text-base font-semibold">{t('sources.learnerCourses.title')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('sources.learnerCourses.body')}</p>
      {isSharingOpen && <p className="mt-1 text-sm text-muted-foreground">{t('sources.learnerCourses.shared')}</p>}
    </section>
  );
}

export default function AttributionRoute() {
  const { t } = useTranslation('legal');

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div className="rounded-xl border bg-card p-6">
        <h2 className="font-display text-base font-semibold">{t('sources.title')}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t('sources.intro')}</p>
      </div>
      <div className="flex flex-col gap-3">
        {SOURCE_CREDITS.map((source) => (
          <SourceCard key={source.id} source={source} />
        ))}
        <LearnerCourses isSharingOpen={COURSE_LICENCE !== null} />
      </div>
    </div>
  );
}
