import type { MetaFunction } from 'react-router';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';

import { H1, H2, P } from '#app/components/typography';
import PublicWrapper from '#app/components/public-wrapper';
import { toExplainLang } from '#app/components/practice/learner/learner-setup';
import { documentTitle, metaLanguage } from '#app/i18n/meta-title';
import { COURSE_LICENCE, type CourseLicence } from '#app/lib/shared-courses/contract';
import { LEGAL_LAST_UPDATED, formatLegalDate } from './last-updated';
import { OPERATOR } from './operator';
import { LegalPageLinks } from './page-links';

/**
 * The terms of use for the hosted instance.
 *
 * NOTHING COMMERCIAL LIVES HERE, AND THAT IS DELIBERATE. Payment was scrapped
 * on 2026-09-01 (see the M175 milestone README). There is no plan, no price, no
 * refund and no subscription clause, because there is no payment to write one
 * about. If money ever enters this product, that is a new document, not an
 * amendment squeezed into section 1.
 *
 * SECTION 4 NAMES WHAT A MACHINE WROTE. The courses, the phrasebook and the word
 * list come from AI models, and the checks recorded in `content/` are programs
 * and other models. When a person has read a course, this sentence changes. A course
 * that a learner makes is checked by the model that the learner chose, if at all
 * (`app/components/own-course/course-claims.tsx`).
 *
 * SECTION 5 IS THE ONE WITH A REAL OBLIGATION IN IT. Three licences meet there:
 * our own texts and the sentences of the packs (`scripts/content/pack/build.ts`),
 * the translator of Mozilla (`scripts/packs/pins.json`), and the dictionary of the
 * old app, whose words are still in what readers saved. CC BY carries an
 * attribution requirement that this document PASSES THROUGH to anyone reusing the
 * content. We cannot waive it, so the terms say so and point at `/attribution`,
 * which renders the list in `app/lib/source-credits.ts`.
 *
 * SECTION 6 HAS ONE EXCEPTION, AND IT IS WHERE A READER'S OWN WORDS BECAME
 * PUBLIC. Lists, notes and revision progress stay the reader's. A question typed
 * on the explain screen of the old app did not: it was released under CC0, and
 * unless it was hidden it stood with its answer on `/browse/explanations`. That
 * page answers 410 now, but nobody can take back a release under CC0, so the
 * paragraph stays.
 *
 * SECTION 8 IS WHAT THE DIGITAL SERVICES ACT ASKS OF A SMALL HOST, Regulation (EU)
 * 2022/2065: the contact point (Articles 11 and 12), the rules for what others
 * write and how we apply them (14), the way to send a notice (16) and the reason
 * behind a decision (17). Its rules on sharing stand there only while somebody can
 * share, and the licence is quoted from `COURSE_LICENCE`, never named here. The
 * reasons for a refusal are in `app/lib/shared-courses/decision.ts`.
 *
 * The party is the legal person in `operator.ts`, named on the imprint page and
 * linked from the lead, never a product name.
 */
export const meta: MetaFunction = ({ matches }) => [
  { title: documentTitle(metaLanguage(matches), 'legal:meta.termsTitle') },
];

/** `licence` is an input so that a test can read the page of the day on which sharing opens. */
export function TermsContent({ licence = COURSE_LICENCE }: { licence?: CourseLicence | null }) {
  const { t, i18n } = useTranslation('legal');

  return (
    <article className="prose prose-zinc dark:prose-invert max-w-none break-words">
      <H1 variant="pageHeader" className="mb-4 text-3xl">
        {t('terms.title')}
      </H1>

      <P variant="subtle" className="mb-8">
        {t('lastUpdated', { date: formatLegalDate(LEGAL_LAST_UPDATED, i18n.language) })}
      </P>

      <P className="mb-8">{t('terms.lead')}</P>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('terms.s1Heading')}</H2>
        <P className="mt-4">{t('terms.s1Body')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('terms.s2Heading')}</H2>
        <P className="mt-4">{t('terms.s2Body1')}</P>
        <P className="mt-4">{t('terms.s2Body2')}</P>
        <P className="mt-4">{t('terms.s2Body3')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('terms.s3Heading')}</H2>
        <P className="mt-4">{t('terms.s3Body')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('terms.s4Heading')}</H2>
        <P className="mt-4">{t('terms.s4Body')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('terms.s5Heading')}</H2>
        <P className="mt-4">{t('terms.s5Body1')}</P>
        <P className="mt-4">{t('terms.s5Body2')}</P>
        <P className="mt-4">{t('terms.s5Body3')}</P>
        <P className="mt-4">
          <Link to="/attribution">{t('terms.attributionLink')}</Link>
        </P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('terms.s6Heading')}</H2>
        <P className="mt-4">{t('terms.s6Body')}</P>
        <P className="mt-4">{t('terms.s6Body2')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('terms.s7Heading')}</H2>
        <P className="mt-4">{t('terms.s7Body1')}</P>
        <P className="mt-4">{t('terms.s7Body2')}</P>
        <P className="mt-4">{t('terms.s7Body3')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('terms.s8Heading')}</H2>
        <P className="mt-4">{t('terms.s8Body1')}</P>
        {licence === null ? (
          <P className="mt-4">{t('terms.s8Closed')}</P>
        ) : (
          <>
            <P className="mt-4">{t('terms.s8Share1')}</P>
            <ul className="mt-4">
              <li>{t('terms.s8ShareItem1')}</li>
              <li>{t('terms.s8ShareItem2')}</li>
              <li>{t('terms.s8ShareItem3')}</li>
              <li>{t('terms.s8ShareItem4')}</li>
            </ul>
            <P className="mt-4">{t('terms.s8Share2')}</P>
            <blockquote>{licence.text[toExplainLang(i18n.language)]}</blockquote>
            <P className="mt-4">{t('terms.s8Share3')}</P>
            <P className="mt-4">{t('terms.s8Share4')}</P>
            <P className="mt-4">{t('terms.s8Share5')}</P>
          </>
        )}
        <P className="mt-4">{t('terms.s8Report1')}</P>
        <P className="mt-4">{t('terms.s8Report2')}</P>
        <P className="mt-4">{t('terms.s8Contact1')}</P>
        <P className="mt-4">
          <a href={`mailto:${OPERATOR.imprintEmail}`}>{OPERATOR.imprintEmail}</a>
        </P>
        <P className="mt-4">{t('terms.s8Contact2')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('terms.s9Heading')}</H2>
        <P className="mt-4">{t('terms.s9Body')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('terms.s10Heading')}</H2>
        <P className="mt-4">{t('terms.s10Body')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('terms.s11Heading')}</H2>
        <P className="mt-4">{t('terms.s11Body')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('terms.s12Heading')}</H2>
        <P className="mt-4">{t('terms.s12Body')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('terms.s13Heading')}</H2>
        <P className="mt-4">{t('terms.s13Body')}</P>
      </section>

      <LegalPageLinks current="terms" />
    </article>
  );
}

export default function Terms() {
  return (
    <PublicWrapper>
      <TermsContent />
    </PublicWrapper>
  );
}
