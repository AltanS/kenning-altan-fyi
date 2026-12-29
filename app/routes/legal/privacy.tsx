import type { MetaFunction } from 'react-router';
import { useTranslation } from 'react-i18next';

import { H1, H2, P } from '#app/components/typography';
import PublicWrapper from '#app/components/public-wrapper';
import { documentTitle, metaLanguage } from '#app/i18n/meta-title';
import { COURSE_LIMITS } from '#app/lib/shared-courses/contract';
import { LEGAL_LAST_UPDATED, formatLegalDate } from './last-updated';
import { LegalPageLinks } from './page-links';
import { OPERATOR } from './operator';

/**
 * The privacy policy, and the one page where a vague sentence is a liability.
 *
 * THE DEVICE COMES FIRST. A reader without an account sends no text that they
 * type, except what they write to a language model that they have connected, and
 * a report about a shared course to us. So the page starts with what stays on the device, then says what
 * every visit sends, then what an account copies to the server. That copy is readable,
 * and section 7 says so, including the sentence about not writing into a note
 * what you would not want the operator to see.
 *
 * EVERY CLAIM HERE WAS READ OUT OF THE CODE. A change to one of these files is a
 * change to this page:
 *   - section 3, the data: the collections in `app/lib/sync/wire.ts`, the limits
 *     in `app/lib/store/history-limit.ts` and `app/lib/store/ports.ts`. The order of
 *     the translators: `app/lib/ai/engine-table.ts`. Only voices of the device:
 *     `app/lib/ai/speech.ts`. The microphone, only on the device: `SpeechIn` in
 *     `app/lib/ai/tutor/contracts.ts`. The files: `scripts/content/pack/build.ts` and
 *     `scripts/packs/pins.json`. Erase: `app/lib/sync/client/erase-device.ts`.
 *   - section 4, what each visit sends: `app/lib/shell/me-store.ts`,
 *     `app/lib/update-store.ts` and `app/lib/packs/client.ts`. The log of the app,
 *     without the query: `app/lib/shell/request-rules.server.ts`. The old links with
 *     a word in them: `app/lib/shell/old-address.ts`.
 *   - section 5: `app/components/site/matomo.tsx` and `app/lib/analytics-host.ts`.
 *   - section 6, the account: `drizzle/schema/users.ts`. Invitations:
 *     `cli/commands/invite.ts` and `app/models/signup-requests.server.ts`. The mail:
 *     `app/services/auth.server.ts`. "Only one kind of email" is true while
 *     `SIGN_UP` is not `open`. Limits: `app/middleware/rate-limit.ts` in memory,
 *     `app/models/mail-quota.server.ts` in the database.
 *   - section 7: `drizzle/schema/sync-v2.ts` and `app/models/sync-rows.server.ts`.
 *     The refused entries: `app/middleware/sync/push-body.ts`. The marks of deleted
 *     words: `favoriteId` and `learnerItemId` in `app/lib/store/ports.ts`.
 *   - section 8: `app/routes/sign-out.tsx`, `app/lib/sync/client/owed-sign-out.ts`,
 *     `open-account.ts` beside it, and `deleteAccount` in
 *     `app/services/auth.server.ts`. Every table of a reader cascades off `users`.
 *     The words that stay: the choice in `app/routes/account.tsx`,
 *     `keep-data-without-account.ts`, the question to the next account in
 *     `app/components/left-over-notice.tsx`, and `goneUserId` in
 *     `app/routes/api.me.ts`, which needs the cookie of the deleted account.
 *   - section 9, the old app: `carryOver` in `app/models/sync-rows.server.ts`, the
 *     public pages that answer 410 in `app/routes/browse.explanations.tsx`, the
 *     tables of `drizzle/schema/old-app/`. What an old tab can still store:
 *     `app/routes/api.v1.sync.blob.ts`. That nothing else answers it:
 *     `app/lib/ended-routes.ts`.
 *   - section 10: `tests/unit/no-text-reaches-a-provider.test.ts` holds that the server has no
 *     client of a model, and `app/models/old-jobs.server.ts` closes the jobs. The
 *     label is `olderAnswer` in `app/components/notebook/note-screen.tsx`.
 *   - section 11, the models of the learner. THE PAGE NAMES NO SINGLE PROVIDER: the
 *     learner chooses one, so the names are examples and stand together. Whom the
 *     app can reach: `DIALECTS` in `app/lib/ai/model/port.ts` and `gate-rpc.ts`
 *     beside it, which also says why a request can name the provider. What a provider
 *     gets: `app/lib/ai/tutor/learner-card.ts` (14 days, 12 words), the prompts in
 *     `moves/` beside it, and `app/lib/own-course/prompts.ts`. "Asks for companies
 *     that do not collect": `body` of OpenRouter in `DIALECTS`. The sign-in:
 *     `app/lib/ai/model/sign-in.ts`. The keys: `app/lib/store/key-store.ts` and
 *     `tests/unit/ai/gate-secrets.test.ts`. The course and the talk under way:
 *     `HIDDEN_KV` in `app/lib/store/maker-keys.ts`. Prices before a connection:
 *     `app/lib/own-course/listed-prices.ts`. The age is from the terms of OpenRouter
 *     and Google, read in December 2026.
 *   - section 12, reading and reports: `app/lib/shared-courses/transport.ts`,
 *     `app/routes/api.v2.courses.$id.report.ts` and
 *     `app/models/course-reports.server.ts`. Sharing:
 *     `drizzle/schema/shared-courses.ts`, `app/models/shared-courses.server.ts` and
 *     `app/models/course-review.server.ts`.
 *   - section 13: `app/lib/shell/head-script.ts`, `app/lib/auth/session-renewal.ts`,
 *     `app/components/ui/sidebar.tsx` and `STORAGE_KEYS` in `app/lib/shell/contract.ts`.
 *
 * NOT IN THIS REPO: the access log and its 15 days, CrowdSec, the backups, and
 * Matomo, which showed shortened addresses and visits of two years ago on 2026-12-26.
 * They belong to the server that Kenning runs on, and its configuration decides.
 *
 * TYPOGRAPHY: `H2 variant="sectionHeader"` rather than the `default` variant
 * the ts-factory-stack boilerplate used. `default` is `text-3xl`, which is
 * LARGER than the page's own `h1` and turns fifteen section headings into
 * fifteen competing titles. A legal document wants a readable column and a
 * clear hierarchy, not a poster.
 */
export const meta: MetaFunction = ({ matches }) => [
  { title: documentTitle(metaLanguage(matches), 'legal:meta.privacyTitle') },
];

/**
 * Whether THIS instance actually measures anything.
 *
 * TRUE SINCE M175/03. `app/components/site/matomo.tsx` carries the tag and
 * `app/root.tsx` renders it on the server pages of the production host, so `s5BodyMatomo` is now
 * the honest sentence and `s5BodyNone` would be a false one. A self-hosted
 * install that drops the tag flips this back in the same change.
 *
 * The rule this encodes, taken from openplate's own correction: a policy that
 * describes measurement which is switched off is a false statement in a legally
 * operative document, even though it over-discloses rather than under-discloses.
 * The reverse is worse, and it is what this constant now asserts against:
 * measurement that runs while the page denies it.
 */
const ANALYTICS_ENABLED = true;

export function PrivacyContent() {
  const { t, i18n } = useTranslation('legal');

  return (
    <article className="prose prose-zinc dark:prose-invert max-w-none break-words">
      <H1 variant="pageHeader" className="mb-4 text-3xl">
        {t('privacy.title')}
      </H1>

      <P variant="subtle" className="mb-8">
        {t('lastUpdated', { date: formatLegalDate(LEGAL_LAST_UPDATED, i18n.language) })}
      </P>

      <P className="mb-8">{t('privacy.lead')}</P>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s1Heading')}</H2>
        <ul className="mt-4">
          <li>{t('privacy.s1Item1')}</li>
          <li>{t('privacy.s1Item2')}</li>
          <li>{t('privacy.s1Item3')}</li>
          <li>{t('privacy.s1Item4')}</li>
          <li>{t('privacy.s1Item5')}</li>
          <li>{t('privacy.s1Item6')}</li>
          <li>{t('privacy.s1Item7')}</li>
          <li>{t('privacy.s1Item8')}</li>
        </ul>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s2Heading')}</H2>
        <P className="mt-4">{t('privacy.s2Body')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s3Heading')}</H2>
        <P className="mt-4">{t('privacy.s3Body1')}</P>
        <P className="mt-4">{t('privacy.s3Body2')}</P>
        <P className="mt-4">{t('privacy.s3Body3')}</P>
        <P className="mt-4">{t('privacy.s3Body4')}</P>
        <P className="mt-4">{t('privacy.s3Body5')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s4Heading')}</H2>
        <P className="mt-4">{t('privacy.s4Body1')}</P>
        <P className="mt-4">{t('privacy.s4Body2')}</P>
        <P className="mt-4">{t('privacy.s4Body3')}</P>
        <P className="mt-4">{t('privacy.s4Body4')}</P>
        <P className="mt-4">{t('privacy.s4Body5')}</P>
        <P className="mt-4">{t('privacy.s4Body6')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s5Heading')}</H2>
        <P className="mt-4">{t(ANALYTICS_ENABLED ? 'privacy.s5BodyMatomo' : 'privacy.s5BodyNone')}</P>
        {ANALYTICS_ENABLED && (
          <>
            <P className="mt-4">{t('privacy.s5Body2')}</P>
            <P className="mt-4">{t('privacy.s5Body3')}</P>
          </>
        )}
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s6Heading')}</H2>
        <P className="mt-4">{t('privacy.s6Body1')}</P>
        <P className="mt-4">{t('privacy.s6Body2')}</P>
        <P className="mt-4">{t('privacy.s6Body3')}</P>
        <P className="mt-4">{t('privacy.s6Body4')}</P>
        <P className="mt-4">{t('privacy.s6Body5')}</P>
        <P className="mt-4">{t('privacy.s6Body6')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s7Heading')}</H2>
        <P className="mt-4">{t('privacy.s7Body1')}</P>
        <P className="mt-4">{t('privacy.s7Body2')}</P>
        <P className="mt-4">{t('privacy.s7Body3')}</P>
        <P className="mt-4">{t('privacy.s7Body4')}</P>
        <P className="mt-4">{t('privacy.s7Body5')}</P>
        <P className="mt-4">{t('privacy.s7BodyMcp')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s8Heading')}</H2>
        <P className="mt-4">{t('privacy.s8Body1')}</P>
        <P className="mt-4">{t('privacy.s8Body2')}</P>
        <P className="mt-4">{t('privacy.s8Body3')}</P>
        <P className="mt-4">{t('privacy.s8Body4')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s9Heading')}</H2>
        <P className="mt-4">{t('privacy.s9Body1')}</P>
        <P className="mt-4">{t('privacy.s9Body2')}</P>
        <P className="mt-4">{t('privacy.s9Body3')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s10Heading')}</H2>
        <P className="mt-4">{t('privacy.s10Body1')}</P>
        <P className="mt-4">{t('privacy.s10Body2')}</P>
        <P className="mt-4">{t('privacy.s10Body3')}</P>
        <P className="mt-4">{t('privacy.s10Body4')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s11Heading')}</H2>
        <P className="mt-4">{t('privacy.s11Body1')}</P>
        <P className="mt-4">{t('privacy.s11Local1')}</P>
        <P className="mt-4">{t('privacy.s11Local2')}</P>
        <P className="mt-4">{t('privacy.s11Provider')}</P>
        <P className="mt-4">{t('privacy.s11Body2')}</P>
        <ul className="mt-4">
          <li>{t('privacy.s11Item1')}</li>
          <li>{t('privacy.s11Item2')}</li>
          <li>{t('privacy.s11Item3')}</li>
          <li>{t('privacy.s11Item4')}</li>
          <li>{t('privacy.s11Item5')}</li>
        </ul>
        <P className="mt-4">{t('privacy.s11Body3')}</P>
        <P className="mt-4">{t('privacy.s11Body4')}</P>
        <P className="mt-4">{t('privacy.s11Body5')}</P>
        <P className="mt-4">{t('privacy.s11Body6')}</P>
        <P className="mt-4">{t('privacy.s11Body7')}</P>
        <P className="mt-4">{t('privacy.s11Body8')}</P>
        <P className="mt-4">{t('privacy.s11Body9')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s12Heading')}</H2>
        <P className="mt-4">{t('privacy.s12Body1')}</P>
        <P className="mt-4">{t('privacy.s12Body2')}</P>
        <P className="mt-4">{t('privacy.s12Body3', { limit: COURSE_LIMITS.reportsPerHour })}</P>
        <P className="mt-4">{t('privacy.s12Share1')}</P>
        <ul className="mt-4">
          <li>{t('privacy.s12ShareItem1')}</li>
          <li>{t('privacy.s12ShareItem2')}</li>
          <li>{t('privacy.s12ShareItem3')}</li>
          <li>{t('privacy.s12ShareItem4')}</li>
          <li>{t('privacy.s12ShareItem5')}</li>
        </ul>
        <P className="mt-4">{t('privacy.s12Share2')}</P>
        <P className="mt-4">{t('privacy.s12Share3')}</P>
        <P className="mt-4">{t('privacy.s12Share4')}</P>
        <P className="mt-4">{t('privacy.s12Share5')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s13Heading')}</H2>
        <P className="mt-4">{t('privacy.s13Body1')}</P>
        <ul className="mt-4">
          <li>{t('privacy.s13Item1')}</li>
          <li>{t('privacy.s13Item2')}</li>
          <li>{t('privacy.s13Item3')}</li>
        </ul>
        <P className="mt-4">{t('privacy.s13Body2')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s14Heading')}</H2>
        <P className="mt-4">{t('privacy.s14Body1')}</P>
        <ul className="mt-4">
          <li>{t('privacy.s14Item1')}</li>
          <li>{t('privacy.s14Item2')}</li>
          <li>{t('privacy.s14Item3')}</li>
          <li>{t('privacy.s14Item4')}</li>
          <li>{t('privacy.s14Item5')}</li>
          <li>{t('privacy.s14Item6')}</li>
          <li>{t('privacy.s14ItemShared')}</li>
          <li>{t('privacy.s14ItemMcp')}</li>
          {ANALYTICS_ENABLED && <li>{t('privacy.s14Item7')}</li>}
        </ul>
        <P className="mt-4">{t('privacy.s14Body2')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s15Heading')}</H2>
        <P className="mt-4">{t('privacy.s15Body1')}</P>
        <P className="mt-4">{t('privacy.s15Body2')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s16Heading')}</H2>
        <P className="mt-4">{t('privacy.s16Body')}</P>
      </section>

      <section className="mb-8">
        <H2 variant="sectionHeader">{t('privacy.s17Heading')}</H2>
        <P className="mt-4">{t('privacy.s17Body')}</P>
        <P className="mt-4">
          <a href={`mailto:${OPERATOR.privacyEmail}`}>{OPERATOR.privacyEmail}</a>
        </P>
      </section>

      <LegalPageLinks current="privacy" />
    </article>
  );
}

export default function Privacy() {
  return (
    <PublicWrapper>
      <PrivacyContent />
    </PublicWrapper>
  );
}
