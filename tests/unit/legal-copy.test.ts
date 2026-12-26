/**
 * The claims the legal copy must keep making, and the ones it must never make.
 *
 * WHY A TEST AND NOT A REVIEW. A rewrite of `app/locales/<locale>/legal.json`
 * can quietly reword a sentence out of existence, and the unflattering half goes
 * first. Four classes of change matter enough to fail the gate:
 *
 *   1. The policy must keep stating what the operator HOLDS: the password hash,
 *      and the READABLE copy that an account puts on the server, with the text
 *      the reader typed in it.
 *   2. The old app may not come back. Until December 2026 an account was
 *      required and each search went to the server. Both were true sentences
 *      for months, so an old branch or an old translation brings them back
 *      easily. The other way round is as wrong: a sentence that says an account
 *      changes nothing. The public questions and the old AI routes are part of
 *      this: they ended in the same month.
 *   3. Nothing commercial, and no promise of encryption. Payment was scrapped on
 *      2026-09-01, and M191/04 deleted every sentence that said the server could
 *      not read the personal data, because it can.
 *   4. No text may say that a person checked the course, the phrasebook or the
 *      word list. Programs and other models did.
 *
 * What the pages say about courses that a learner makes or shares is in
 * `legal-own-courses.test.ts`, which reads the pages and not only their texts.
 *
 * The assertions are on TOPIC WORDS, never on a whole sentence, so a legitimate
 * rewording passes and a dropped disclosure does not. The vacuity guard below
 * is what stops a mistyped path from making all of it green.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Reads one catalogue as raw text: these assertions are about the prose, not the shape. */
function readLegalCopy(locale: string): string {
  return readFileSync(new URL(`app/locales/${locale}/legal.json`, `file://${REPO_ROOT}`), 'utf8');
}

const english = readLegalCopy('en');
const german = readLegalCopy('de');

interface Claim {
  claim: string;
  pattern: RegExp;
}

/** What the English copy has to keep saying, and the words that carry it. */
const REQUIRED_CLAIMS: readonly Claim[] = [
  { claim: 'no account is needed', pattern: /you need no account/i },
  { claim: 'translation runs on the device', pattern: /translation runs on your device/i },
  { claim: 'the account record holds a password hash', pattern: /password hash/i },
  { claim: 'the synced copy is readable by the operator', pattern: /readable json\. we can read that data/i },
  { claim: 'the text a reader types is part of that copy', pattern: /includes the text you type/i },
  { claim: 'words from before the sign-in are copied too', pattern: /before you signed in is copied/i },
  { claim: 'signing out deletes the words here only when the reader chooses it', pattern: /if you do not choose this, your words stay on the device/i },
  { claim: 'the next account is asked about what a deleted account left', pattern: /next account that signs in[^.]*is asked/i },
  { claim: 'an old tab can still store something', pattern: /tab that still runs the old app can still store/i },
  { claim: 'no question is published any more', pattern: /no new questions are published/i },
  { claim: 'the access log holds the IP address', pattern: /access log: your ip address/i },
  { claim: 'an old link sends its word', pattern: /old app can hold a word in the address/i },
  { claim: 'the legal bases are named', pattern: /art\. 6\(1\)\(f\) gdpr[^]*art\. 6\(1\)\(b\) gdpr/i },
  { claim: 'the model provider of the old app is named', pattern: /gemini/i },
  { claim: 'the AI Act disclosure duty is stated', pattern: /article 50/i },
  { claim: 'no person checked the course', pattern: /no person has checked/i },
  { claim: 'the counter for reset mails is described', pattern: /hash of your email address with a number/i },
  { claim: 'the hosting location is named', pattern: /hetzner/i },
  { claim: 'the CC BY attribution obligation is passed through', pattern: /carry that attribution/i },
];

/** The German counterpart of each claim above that a translation could lose. */
const REQUIRED_GERMAN_CLAIMS: readonly Claim[] = [
  { claim: 'no account is needed', pattern: /Sie brauchen kein Konto/i },
  { claim: 'translation runs on the device', pattern: /Übersetzung läuft auf Ihrem Gerät/i },
  { claim: 'the account record holds a password hash', pattern: /Passwort-Hash/i },
  { claim: 'the synced copy is readable by the operator', pattern: /lesbares JSON\. Wir können diese Daten lesen/i },
  { claim: 'the text a reader types is part of that copy', pattern: /Dazu gehört der Text, den Sie eingeben/i },
  { claim: 'signing out deletes the words here only when the reader chooses it', pattern: /Wenn Sie das nicht auswählen, bleiben Ihre Wörter auf dem Gerät/i },
  { claim: 'the next account is asked about what a deleted account left', pattern: /das nächste Konto[^.]*wird gefragt/i },
  { claim: 'an old tab can still store something', pattern: /Tab, in dem noch die alte App läuft, kann dort weiterhin/i },
  { claim: 'no question is published any more', pattern: /keine neuen Fragen veröffentlicht/i },
  { claim: 'an old link sends its word', pattern: /alten App können ein Wort in der Adresse/i },
  { claim: 'the legal bases are named', pattern: /Buchst\. f DSGVO[^]*Buchst\. b DSGVO/i },
  { claim: 'no person checked the course', pattern: /Kein Mensch hat sie geprüft/i },
];

/** Vocabulary that cannot be true of this product, in either language. */
const FORBIDDEN = /stripe|subscription|refund|pricing|paid plan|encrypt|verschlüssel|passphrase/i;

/** What was true of the old app and is false now, in either language. */
const OUTDATED =
  /account is required|needs? a free account|signing out clears|as plaintext|vote on public questions|still answers the interfaces|Konto ist erforderlich|kostenloses Konto|Abmelden entfernt|im Klartext an|über öffentliche Fragen abstimmen|beantwortet die Schnittstellen|nothing new is published|nichts Neues veröffentlicht|Neither the app nor our server sends|Weder die App noch unser Server sendet/i;

/** German legal copy says Sie. */
const INFORMAL_GERMAN = /(?<!\p{L})(du|dich|dir|dein\p{L}*|versuch|schreibe)(?!\p{L})/iu;

const LONG_DASH = /[\u2013\u2014]/;

/** Sentences that say a person checked something. "No person" and "nicht von einem Menschen" are fine. */
function claimsOfAPersonsCheck(copy: string): string[] {
  return copy
    .split(/[.\n]/)
    .filter((sentence) => /\b(person|human|teacher|Mensch\p{L}*|Lehrer\p{L}*)\b/iu.test(sentence))
    .filter((sentence) => /check|review|geprüft|prüft/i.test(sentence))
    .filter((sentence) => !/\b(no|not|kein\p{L}*|nicht)\b/iu.test(sentence));
}

describe('legal copy', () => {
  it('reads both catalogues (guards every assertion below)', () => {
    assert.ok(english.length > 5000, `en/legal.json is ${english.length} characters, expected a full document`);
    assert.ok(german.length > 5000, `de/legal.json is ${german.length} characters, expected a full document`);
  });

  for (const { claim, pattern } of REQUIRED_CLAIMS) {
    it(`states in English that ${claim}`, () => {
      assert.ok(pattern.test(english), `en/legal.json no longer matches ${String(pattern)}`);
    });
  }

  for (const { claim, pattern } of REQUIRED_GERMAN_CLAIMS) {
    it(`states in German that ${claim}`, () => {
      assert.ok(pattern.test(german), `de/legal.json no longer matches ${String(pattern)}`);
    });
  }

  it('carries no payment, plan or encryption vocabulary, in either language', () => {
    const hits = [
      ...(FORBIDDEN.test(english) ? ['app/locales/en/legal.json'] : []),
      ...(FORBIDDEN.test(german) ? ['app/locales/de/legal.json'] : []),
    ];
    assert.deepEqual(
      hits,
      [],
      `This product takes no payment and encrypts nothing on the device. Remove that copy from: ${hits.join(', ')}`,
    );
  });

  it('says nothing that was only true of the old app', () => {
    assert.equal(OUTDATED.exec(english)?.[0], undefined);
    assert.equal(OUTDATED.exec(german)?.[0], undefined);
  });

  it('says nowhere that a person checked the content', () => {
    assert.deepEqual([...claimsOfAPersonsCheck(english), ...claimsOfAPersonsCheck(german)], []);
  });

  it('calls the German reader Sie, and writes no long dashes', () => {
    assert.equal(INFORMAL_GERMAN.exec(german)?.[0], undefined);
    assert.doesNotMatch(english + german, LONG_DASH);
  });

  it('discriminates (guards the matchers themselves)', () => {
    assert.ok(REQUIRED_CLAIMS.every(({ pattern }) => !pattern.test('a document about nothing at all')));
    assert.ok(REQUIRED_GERMAN_CLAIMS.every(({ pattern }) => !pattern.test('ein Dokument ohne jeden Inhalt')));
    assert.ok(FORBIDDEN.test('cancel your subscription'));
    assert.ok(FORBIDDEN.test('the blob is encrypted on your device'));
    assert.ok(FORBIDDEN.test('der Datenblock ist verschlüsselt'));
    assert.ok(!FORBIDDEN.test('the service is free of charge'));
    assert.ok(OUTDATED.test('An account is required. You can open the home page without one.'));
    assert.ok(OUTDATED.test('Ein Konto ist erforderlich.'));
    assert.ok(OUTDATED.test('You can vote on public questions and report them.'));
    assert.ok(OUTDATED.test('Sie können über öffentliche Fragen abstimmen.'));
    assert.ok(INFORMAL_GERMAN.test('Was du eingibst, erreicht unseren Server.'));
    assert.ok(!INFORMAL_GERMAN.test('Das Individuum und die Direktion.'));
    assert.equal(claimsOfAPersonsCheck('A person has checked every course. No person has checked it.').length, 1);
    assert.equal(claimsOfAPersonsCheck('Ein Mensch hat jeden Kurs geprüft. Kein Mensch hat sie geprüft.').length, 1);
  });
});
