/**
 * What the legal pages say about the language models of a learner, and about
 * courses that learners share.
 *
 * TWO THINGS CAN GO WRONG WITHOUT A SOUND. The code changes and the sentence
 * stays: so the numbers, the companies and the reasons are compared with the code
 * here. And the licence stands in one place, `COURSE_LICENCE`, which the pages quote.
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

import { createWireAdapter } from '#app/lib/ai/model/adapters/wire';
import { startingCaps } from '#app/lib/ai/model/caps';
import { dialectOf, DIALECTS } from '#app/lib/ai/model/port';
import { BROWSER_SURROUNDINGS } from '#app/lib/ai/model/surroundings';
import type { ExplainLang } from '#app/lib/lang';
import { SHORT_LIST } from '#app/lib/own-course/model-choice';
import { COURSE_LICENCE, COURSE_LIMITS } from '#app/lib/shared-courses/contract';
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

const privacyIn = (language: ExplainLang): string => pageIn(language, createElement(PrivacyContent));
const termsIn = (language: ExplainLang): string => pageIn(language, createElement(TermsContent));

function textsNamed(texts: Record<string, string>, name: RegExp): string[] {
  return Object.entries(texts).flatMap(([key, text]) => (name.test(key) ? [text] : []));
}

interface SharingTexts {
  privacy: string[];
  terms: string[];
}

/** The texts that belong to sharing, by the name of their key. */
function sharingTexts(language: ExplainLang): SharingTexts {
  const { privacy, terms } = COPY[language];
  return {
    privacy: textsNamed(privacy, /^s\d+(?:Share|ItemShared)/),
    terms: textsNamed(terms, /^s\d+Share/),
  };
}

describe('what the legal pages say about sharing', () => {
  for (const language of LANGUAGES) {
    it(`say all of it, with the licence word for word: ${language}`, () => {
      const privacyPage = privacyIn(language);
      const termsPage = termsIn(language);
      const { privacy, terms } = sharingTexts(language);
      assert.ok(privacy.length >= 10 && terms.length >= 9, 'the search finds almost no text about sharing');
      assert.deepEqual(privacy.filter((text) => !privacyPage.includes(text)), []);
      assert.deepEqual(terms.filter((text) => !termsPage.includes(text)), []);
      assert.ok(termsPage.includes(COURSE_LICENCE.text[language]));
    });

    it(`leave the licence to the constant that they quote: ${language}`, () => {
      const { privacy, terms } = sharingTexts(language);
      // The label of the link to the deed is the one text that has to name it.
      const prose = terms.filter((text) => text !== COPY[language].terms.s8Deed);
      const sources = Object.values(COPY[language].sources.learnerCourses);
      assert.doesNotMatch([...privacy, ...prose, ...sources].join(' '), /CC0|CC BY|Creative Commons|public domain|gemeinfrei|\bMIT\b/);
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
    const page = pageIn('en', createElement(LearnerCourses));
    assert.ok(page.includes(en.sources.learnerCourses.shared));
    assert.ok(page.includes(en.sources.learnerCourses.body));
  });
});

interface Claim {
  claim: string;
  en: RegExp;
  de: RegExp;
}

/** What stands on the privacy page. */
const PRIVACY_CLAIMS: readonly Claim[] = [
  { claim: 'our server sees neither the text nor the key', en: /sees neither what you write nor your key/, de: /er sieht weder das, was Sie schreiben, noch Ihren Schlüssel/ },
  { claim: 'a model on the device sends nothing', en: /run on your device, and what you write to them does not leave it/, de: /laufen auf Ihrem Gerät, und was Sie ihnen schreiben, verlässt es nicht/ },
  { claim: 'a model at home gets the text, and nobody else', en: /straight to the program that runs there.*neither to us nor to a provider/, de: /direkt an das Programm, das dort läuft.*weder zu uns noch zu einem Anbieter/ },
  { claim: 'the contract is with the provider', en: /contract is with the provider, not with us/, de: /Vertrag besteht mit dem Anbieter, nicht mit uns/ },
  { claim: 'a provider sees the IP address', en: /your key, your IP address/, de: /Ihren Schlüssel, Ihre IP-Adresse/ },
  { claim: 'the tutor sends what the learner writes, and facts about their learning', en: /your question, the word, sentence, or rule.*your level, the lessons you are at, up to 12 of your words.*last 14 days/, de: /Ihre Frage, das Wort, den Satz oder die Regel.*Ihr Niveau, die Lektionen, bei denen Sie sind, bis zu 12 Ihrer Wörter.*letzten 14 Tagen/ },
  { claim: 'a talk is sent line by line', en: /each line that you write/, de: /jede Zeile, die Sie schreiben/ },
  { claim: 'a wish is sent as it was typed', en: /your wish as you typed it/, de: /Ihren Wunsch, wie Sie ihn eingegeben haben/ },
  { claim: 'a provider can pass the texts on', en: /can pass your texts on to the company that runs the model/, de: /kann Ihre Texte an das Unternehmen weitergeben, das das von Ihnen gewählte Modell betreibt/ },
  { claim: 'nothing goes to a provider before the learner connects', en: /Before you connect a provider, nothing goes to it/, de: /Bevor Sie einen Anbieter verbinden, gelangt nichts zu ihm/ },
  { claim: 'our access log can name the provider or the learner\'s own server', en: /can name your provider or your own server/, de: /Ihren Anbieter oder Ihren eigenen Server nennen/ },
  { claim: 'a stored key can be read by a harmful script', en: /harmful script or extension could then read them/, de: /schädliches Skript oder eine schädliche Erweiterung könnte sie dann auslesen/ },
  { claim: 'signing out deletes the keys', en: /Signing out always deletes the keys/, de: /Beim Abmelden werden die Schlüssel zu Ihren Sprachmodellen immer aus diesem Browser gelöscht/ },
  { claim: 'the key lives on at the provider', en: /At the provider the key stays valid until/, de: /Beim Anbieter bleibt der Schlüssel gültig, bis/ },
  { claim: 'speech is recognised on the device or not at all', en: /Your voice does not leave the device, and the app stores no recording/, de: /Ihre Stimme verlässt das Gerät nicht, und die App speichert keine Aufnahme/ },
  { claim: 'a course is copied with an account', en: /the courses that you made or added, and your answers/, de: /die Kurse, die Sie erstellt oder hinzugefügt haben, sowie Ihre Antworten/ },
  { claim: 'the address of an opened course is in the access log', en: /address of a course that you open stands in the access log together with your IP address/, de: /Adresse eines Kurses, den Sie öffnen, steht aber zusammen mit Ihrer IP-Adresse im Zugriffsprotokoll/ },
  { claim: 'a report names nobody', en: /The form sends no name, no email address, and no account/, de: /Das Formular sendet keinen Namen, keine E-Mail-Adresse und kein Konto/ },
  { claim: 'a report has no other end than the account of the author', en: /keep a report until the author of the course deletes their account/, de: /bewahren eine Meldung auf, bis der Autor des Kurses sein Konto löscht/ },
];

const TERMS_CLAIMS: readonly Claim[] = [
  { claim: 'a course of a learner can be wrong', en: /can contain wrong rules and wrong answers/, de: /kann falsche Regeln und falsche Antworten enthalten/ },
  { claim: 'the learner pays the provider', en: /You pay the provider for its models/, de: /Sie bezahlen den Anbieter für seine Modelle/ },
  { claim: 'the limit of a course does not hold for the tutor', en: /This limit does not hold for the tutor/, de: /Dieses Limit gilt nicht für den Tutor/ },
  { claim: 'an answer of the tutor can be wrong', en: /What a model writes can be wrong/, de: /Was ein Modell schreibt, kann falsch sein/ },
  { claim: 'we do not vouch for the language of others', en: /do not vouch for the language/, de: /Für die Sprache stehen wir nicht ein/ },
  { claim: 'a notice gets an answer', en: /confirm that we have it\. We tell you what we decide/, de: /bestätigen dann, dass wir Ihre Nachricht haben\. Wir teilen Ihnen mit, was wir entscheiden/ },
  { claim: 'the contact point has its articles', en: /Articles 11 and 12 of the EU Digital Services Act \(Regulation \(EU\) 2022\/2065\)/, de: /Art\. 11 und 12 des Gesetzes über digitale Dienste der EU \(Verordnung \(EU\) 2022\/2065\)/ },
];

const SURROUNDINGS = { ...BROWSER_SURROUNDINGS, isOnline: () => true, permission: () => Promise.resolve('unknown' as const) };

const CLOUD_NAMES = { anthropic: 'Anthropic', google: 'Google', mistral: 'Mistral', openai: 'OpenAI', openrouter: 'OpenRouter' };

function checkClaims({ page, name, claims, language }: { page: string; name: string; claims: readonly Claim[]; language: ExplainLang }): void {
  for (const { claim, [language]: pattern } of claims) {
    it(`${name}, ${language}: ${claim}`, () => assert.match(page, pattern));
  }
}

describe('what the pages say about models and courses of learners', () => {
  for (const language of LANGUAGES) {
    const privacyPage = privacyIn(language);
    const termsPage = termsIn(language);
    checkClaims({ page: privacyPage, name: 'privacy', claims: PRIVACY_CLAIMS, language });
    checkClaims({ page: termsPage, name: 'terms', claims: TERMS_CLAIMS, language });

    it(`fills every place, and gives the address for notices: ${language}`, () => {
      assert.doesNotMatch(privacyPage + termsPage, /\{\{|privacy\.s\d|terms\.s\d/);
      assert.ok(termsPage.includes(OPERATOR.imprintEmail));
      assert.match(privacyPage, new RegExp(`\\b${COURSE_LIMITS.reportsPerHour} (?:reports in an hour|Meldungen pro Stunde)`));
    });
  }

  it('name the providers as examples, and never one of them alone', () => {
    const names = Object.values(CLOUD_NAMES);
    // The old app is over: its two companies are a fact and no choice of the learner.
    const old = /old app|alten? App/;
    for (const { privacy, terms } of [en, de]) {
      const sentences = Object.values({ ...privacy, ...terms }).flatMap((text) => text.split(/(?<=[.:]) /u));
      const named = sentences.filter((sentence) => !old.test(sentence)).map((sentence) => names.filter((name) => sentence.includes(name)));
      assert.deepEqual(named.filter((found) => found.length === 1), []);
      assert.ok(named.some((found) => found.length === names.length), 'the example list has all of them');
    }
  });

  it('knows every provider that the app offers', () => {
    const offered = DIALECTS.filter(({ place }) => place === 'cloud').map(({ provider }) => provider);
    assert.deepEqual(offered.toSorted(), Object.keys(CLOUD_NAMES).toSorted());
    const suggested = [...SHORT_LIST.advanced, ...SHORT_LIST.fast].map(({ id }) => id.split('/')[0] ?? '');
    for (const company of suggested) assert.ok(company.replace('mistralai', 'mistral') in CLOUD_NAMES, company);
  });
});

type Table = typeof shared | typeof reports;

/** The columns that section 12 of the privacy policy speaks about. */
const LISTED_OF_REPORTS = 'id course_id version exercise_id reason text state reporter_user_id created_at done_at'.split(' ');
/** "rough" is part of what we decide: the mark "Has rough words". */
const LISTED_OF_COURSES = [
  'course_id version user_id public_name lang level explain_in title goal body bytes rough licence licence_agreed_at',
  'content_hash state reason shared_at decided_at decided_by read_by updated_at ui_lang changed_at',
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
  it('asks the one provider that lets us ask for it for companies that collect nothing', async () => {
    const sent: RequestInit[] = [];
    const dialect = dialectOf('openrouter');
    const adapter = createWireAdapter({
      send: async (_address, init) => {
        sent.push(init ?? {});
        return new Response('{}');
      },
      dialect,
      place: dialect.place,
      baseUrl: dialect.baseUrl ?? '',
      readKey: () => 'sk-test',
      surroundings: SURROUNDINGS,
    });
    const info = { id: 'a/writer', name: null, caps: startingCaps(dialect), capsFrom: 'default', price: null, priceFrom: 'unknown' } as const;
    await adapter.ask({ info, request: { purpose: 'test', system: 's', messages: [{ role: 'user', content: 'u' }], maxTokens: 1, thinking: 'off' } });

    assert.match(String(sent[0]?.body), /"data_collection":"deny"/);
    assert.equal(sent[0]?.credentials, 'omit');
  });

  it('forgets the keys at sign-out before it looks at what happens to the words', () => {
    const [, action = ''] = read('app/routes/sign-out.tsx').split('export async function clientAction');
    const forgets = action.indexOf('await forgetKeys()');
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
