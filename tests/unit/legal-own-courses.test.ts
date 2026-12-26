/**
 * What the legal pages say about courses that a learner lets a model write, and
 * about courses that learners share.
 *
 * TWO THINGS CAN GO WRONG WITHOUT A SOUND. The code changes and the sentence
 * stays: so the numbers, the companies and the reasons are compared with the code
 * here. And the switch is turned: `COURSE_LICENCE` opens sharing, so both states
 * of the pages are read here, the closed one of today and the open one of later.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { createRoutesStub } from 'react-router';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { createInstance } from 'i18next';

import type { ExplainLang } from '#app/lib/lang';
import { SHORT_LIST } from '#app/lib/own-course/model-choice';
import { createOpenRouter } from '#app/lib/own-course/worker/openrouter';
import { COURSE_LICENCE, COURSE_LIMITS, type CourseLicence } from '#app/lib/shared-courses/contract';
import { DECISION_REASON_IDS } from '#app/lib/shared-courses/decision';
import de from '#app/locales/de/legal.json';
import en from '#app/locales/en/legal.json';
import { LearnerCourses } from '#app/routes/attribution';
import { OPERATOR } from '#app/routes/legal/operator';
import { PrivacyContent } from '#app/routes/legal/privacy';
import { TermsContent } from '#app/routes/legal/terms';
import { courseReports, sharedCourses } from '#drizzle/schema/shared-courses';

const LANGUAGES = ['en', 'de'] as const satisfies readonly ExplainLang[];
const COPY = { en, de };
const LICENCE: CourseLicence = { id: 'test-1', text: { en: 'I give it away for the test.', de: 'Ich verschenke es im Test.' } };

const shared = getTableConfig(sharedCourses);
const reports = getTableConfig(courseReports);

const read = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

/** The words of a page, as a reader gets them. */
function pageIn(language: ExplainLang, element: ReactElement): string {
  const i18n = createInstance();
  void i18n.use(initReactI18next).init({
    lng: language,
    resources: { en: { legal: en }, de: { legal: de } },
    interpolation: { escapeValue: false },
  });
  const Page = createRoutesStub([{ path: '/', Component: () => createElement(I18nextProvider, { i18n }, element) }]);
  return renderToStaticMarkup(createElement(Page))
    .replaceAll(/<[^>]+>/g, ' ')
    .replaceAll('&quot;', '"')
    .replaceAll('&#x27;', "'");
}

const privacyIn = (language: ExplainLang, isSharingOpen: boolean): string => pageIn(language, createElement(PrivacyContent, { isSharingOpen }));
const termsIn = (language: ExplainLang, licence: CourseLicence | null): string => pageIn(language, createElement(TermsContent, { licence }));

function textsNamed(texts: Record<string, string>, name: RegExp): string[] {
  return Object.entries(texts).flatMap(([key, text]) => (name.test(key) ? [text] : []));
}

interface SharingTexts {
  privacy: string[];
  terms: string[];
  /** What stands in their place while nobody can share. */
  closed: string[];
}

/** The texts that belong to sharing, by the name of their key. */
function sharingTexts(language: ExplainLang): SharingTexts {
  const { privacy, terms } = COPY[language];
  return {
    privacy: textsNamed(privacy, /^s\d+(?:Share|ItemShared)/),
    terms: textsNamed(terms, /^s\d+Share/),
    closed: [privacy.s12Closed, terms.s8Closed],
  };
}

describe('the legal pages while nobody can share a course', () => {
  for (const language of LANGUAGES) {
    it(`say so, and nothing else about sharing: ${language}`, () => {
      const pages = `${privacyIn(language, false)} ${termsIn(language, null)}`;
      const { privacy, terms, closed } = sharingTexts(language);
      assert.ok(privacy.length >= 10 && terms.length >= 9, 'the search finds almost no text about sharing');
      assert.deepEqual([...privacy, ...terms].filter((text) => pages.includes(text)), []);
      assert.deepEqual(closed.filter((text) => !pages.includes(text)), []);
    });
  }

  it('follow the switch of the server by themselves', () => {
    const today = pageIn('en', createElement(PrivacyContent, {})) + pageIn('en', createElement(TermsContent, {}));
    assert.equal(today.includes(en.terms.s8Closed), COURSE_LICENCE === null);
    assert.equal(today.includes(en.terms.s8Share1), COURSE_LICENCE !== null);
  });
});

describe('the legal pages once sharing is open', () => {
  for (const language of LANGUAGES) {
    it(`say all of it, with the licence word for word: ${language}`, () => {
      const privacyPage = privacyIn(language, true);
      const termsPage = termsIn(language, LICENCE);
      const { privacy, terms, closed } = sharingTexts(language);
      assert.deepEqual(privacy.filter((text) => !privacyPage.includes(text)), []);
      assert.deepEqual(terms.filter((text) => !termsPage.includes(text)), []);
      assert.deepEqual(closed.filter((text) => `${privacyPage} ${termsPage}`.includes(text)), []);
      assert.ok(termsPage.includes(LICENCE.text[language]));
    });

    it(`name no licence themselves, because the owner chooses it: ${language}`, () => {
      const { privacy, terms } = sharingTexts(language);
      const sources = Object.values(COPY[language].sources.learnerCourses);
      assert.doesNotMatch([...privacy, ...terms, ...sources].join(' '), /CC0|CC BY|Creative Commons|public domain|gemeinfrei|\bMIT\b/);
    });
  }

  it('forbid what the owner can refuse a course for', () => {
    const { s8ShareItem1, s8ShareItem2, s8ShareItem3, s8ShareItem4, s8Share4 } = en.terms;
    const said = {
      language: /its language is wrong/.test(s8Share4),
      insult: /insults, threats/.test(s8ShareItem2),
      advert: /advertising/.test(s8ShareItem4),
      private: /private people/.test(s8ShareItem3),
      copied: /copied/.test(s8ShareItem1),
      other: /breaks these rules or the law/.test(s8Share4),
    } satisfies Record<(typeof DECISION_REASON_IDS)[number], boolean>;
    assert.deepEqual(DECISION_REASON_IDS.filter((reason) => !said[reason]), []);
  });

  it('say on the sources page that each shared course has its licence', () => {
    const open = pageIn('en', createElement(LearnerCourses, { isSharingOpen: true }));
    const closed = pageIn('en', createElement(LearnerCourses, { isSharingOpen: false }));
    assert.ok(open.includes(en.sources.learnerCourses.shared));
    assert.ok(!closed.includes(en.sources.learnerCourses.shared));
    assert.ok(closed.includes(en.sources.learnerCourses.body));
  });
});

interface Claim {
  claim: string;
  en: RegExp;
  de: RegExp;
}

/** What stands on the privacy page whether sharing is open or not. */
const PRIVACY_CLAIMS: readonly Claim[] = [
  { claim: 'our server sees neither the wish nor the key', en: /sees neither your wish nor your key/, de: /sieht weder Ihren Wunsch noch Ihren Schlüssel/ },
  { claim: 'the contract is with OpenRouter', en: /with OpenRouter, not with us/, de: /mit OpenRouter, nicht mit uns/ },
  { claim: 'OpenRouter sees the IP address', en: /your key, your IP address/, de: /Ihren Schlüssel, Ihre IP-Adresse/ },
  { claim: 'OpenRouter passes the texts on', en: /passes these texts on to the company whose model you chose/, de: /gibt diese Texte an die Firma weiter/ },
  { claim: 'the price list is asked for without an account', en: /prices of the models\. This also happens if you have no account/, de: /Preisen der Modelle\. Das geschieht auch, wenn Sie dort kein Konto haben/ },
  { claim: 'a stored key can be read by a harmful script', en: /harmful script or extension could then read it/, de: /schädliches Skript oder eine Erweiterung könnte ihn dann lesen/ },
  { claim: 'signing out deletes the key', en: /Signing out always deletes the key/, de: /löscht das Abmelden immer/ },
  { claim: 'the key lives on at OpenRouter', en: /At OpenRouter the key stays valid until/, de: /Bei OpenRouter bleibt der Schlüssel gültig, bis/ },
  { claim: 'a course is copied with an account', en: /the courses that you made or added, and your answers/, de: /die Kurse, die Sie erstellt oder hinzugefügt haben, sowie Ihre Antworten/ },
  { claim: 'the address of an opened course is in the access log', en: /address of a course that you open stands in the access log together with your IP address/, de: /Adresse eines Kurses, den Sie öffnen, steht aber zusammen mit Ihrer IP-Adresse im Zugriffsprotokoll/ },
  { claim: 'a report names nobody', en: /The form sends no name, no email address, and no account/, de: /Das Formular sendet keinen Namen, keine E-Mail-Adresse und kein Konto/ },
  { claim: 'a report has no other end than the account of the author', en: /keep a report until the author of the course deletes their account/, de: /bewahren eine Meldung auf, bis der Autor des Kurses sein Konto löscht/ },
];

const TERMS_CLAIMS: readonly Claim[] = [
  { claim: 'a course of a learner can be wrong', en: /can contain wrong rules and wrong answers/, de: /kann falsche Regeln und falsche Antworten enthalten/ },
  { claim: 'the learner pays OpenRouter', en: /You pay OpenRouter for the models/, de: /Für die Modelle bezahlen Sie OpenRouter/ },
  { claim: 'we do not vouch for the language of others', en: /do not vouch for the language/, de: /Für die Sprache stehen wir nicht ein/ },
  { claim: 'a notice gets an answer', en: /confirm that we have it\. We tell you what we decide/, de: /bestätigen dann, dass wir Ihre Nachricht haben\. Wir teilen Ihnen mit, was wir entscheiden/ },
  { claim: 'the contact point has its articles', en: /Articles 11 and 12 of the EU Digital Services Act \(Regulation \(EU\) 2022\/2065\)/, de: /Art\. 11 und 12 des Gesetzes über digitale Dienste der EU \(Verordnung \(EU\) 2022\/2065\)/ },
];

describe('what the pages say about courses of learners', () => {
  for (const language of LANGUAGES) {
    const privacyPage = privacyIn(language, false);
    const termsPage = termsIn(language, null);
    for (const claim of PRIVACY_CLAIMS) {
      it(`privacy, ${language}: ${claim.claim}`, () => assert.match(privacyPage, claim[language]));
    }
    for (const claim of TERMS_CLAIMS) {
      it(`terms, ${language}: ${claim.claim}`, () => assert.match(termsPage, claim[language]));
    }

    it(`fills every place, and gives the address for notices: ${language}`, () => {
      assert.doesNotMatch(privacyPage + termsPage, /\{\{|privacy\.s\d|terms\.s\d/);
      assert.ok(termsPage.includes(OPERATOR.imprintEmail));
      assert.match(privacyPage, new RegExp(`\\b${COURSE_LIMITS.reportsPerHour} (?:reports in an hour|Meldungen pro Stunde)`));
    });
  }

  it('names the companies of the models that we suggest', () => {
    const companies = { anthropic: 'Anthropic', openai: 'OpenAI', google: 'Google', mistralai: 'Mistral' };
    const suggested = new Set([...SHORT_LIST.advanced, ...SHORT_LIST.fast].map(({ id }) => id.split('/')[0]));
    assert.deepEqual(suggested, new Set(Object.keys(companies)));
    for (const name of Object.values(companies)) for (const { privacy } of [en, de]) assert.ok(privacy.s11Body3.includes(name), name);
  });
});

type Table = typeof shared | typeof reports;

/** The columns that section 12 of the privacy policy speaks about. */
const LISTED_OF_REPORTS = 'id course_id version exercise_id reason text state reporter_user_id created_at done_at'.split(' ');
/** "rough" is part of what we decide: the mark "Has rough words". */
const LISTED_OF_COURSES = [
  'course_id version user_id public_name lang level explain_in title goal body bytes rough licence licence_agreed_at',
  'content_hash state reason shared_at decided_at decided_by read_by updated_at',
].flatMap((line) => line.split(' '));

function unlisted({ columns }: Table, listed: readonly string[]): string[] {
  return columns.map(({ name }) => name).filter((name) => !listed.includes(name));
}

/** What happens to a row when the row that this column names is deleted. */
function endOf({ foreignKeys }: Table, column: string): string | undefined {
  return foreignKeys.find((key) => key.reference().columns.some(({ name }) => name === column))?.onDelete;
}

/** Each sentence of the pages is true only while the code is as it is here. Whoever has to change a line reads the page. */
describe('the code behind the sentences', () => {
  it('asks OpenRouter for providers that collect nothing, and for the prices without a key', async () => {
    const sent: RequestInit[] = [];
    const router = createOpenRouter(async (_address, init) => {
      sent.push(init ?? {});
      return new Response('{}');
    });
    const prompt = { system: 's', user: 'u' };
    await router.ask(
      { step: 'plan', model: 'a/writer', schema: { type: 'object' }, prompt, effort: 'medium', maxTokens: 1 },
      { key: 'sk-test', signal: new AbortController().signal },
    );
    await router.prices();

    const [question, prices] = sent;
    assert.match(String(question?.body), /"data_collection":"deny"/);
    assert.equal(question?.credentials, 'omit');
    assert.equal(prices?.credentials, 'omit');
    assert.equal(prices?.headers, undefined);
    assert.equal(prices?.body, undefined);
  });

  it('forgets the key at sign-out before it looks at what happens to the words', () => {
    const [, action = ''] = read('app/routes/sign-out.tsx').split('export async function clientAction');
    const forgets = action.indexOf('await forgetKey()');
    assert.ok(forgets > 0);
    assert.ok(forgets < action.indexOf('deletion.success ?'));
  });

  it('sends every report of the app without an account', () => {
    const sheet = read('app/components/shared-courses/report-sheet.tsx');
    assert.match(sheet, /wantsAnswer: false/);
    assert.doesNotMatch(sheet, /wantsAnswer: true|userId/);
  });

  it('stores no more than the privacy policy lists', () => {
    assert.deepEqual(unlisted(reports, LISTED_OF_REPORTS), []);
    assert.deepEqual(unlisted(shared, LISTED_OF_COURSES), []);
  });

  it('deletes shared courses with the account, and the reports with the course', () => {
    assert.equal(endOf(shared, 'user_id'), 'cascade');
    assert.equal(endOf(reports, 'course_id'), 'cascade');
  });
});
