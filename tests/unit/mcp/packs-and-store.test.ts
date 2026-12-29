import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import type { Concept, LexiconPack, SentencePack } from '#app/lib/dictionary/contracts';
import type { PackEntry, PackFile } from '#app/lib/packs/manifest';
import { createServerPackRegistry, resolvePackFilePath } from '#app/lib/mcp/packs.server';
import {
  canonicalOrigin,
  DEFAULT_OAUTH_SCOPES,
  formActionSourceForRedirect,
  hasScope,
  isAllowedRedirectUri,
  isCimdClientId,
  isPrivateOrReservedIp,
  matchesResource,
  MCP_SCOPES,
  mcpDeviceId,
  mcpResourceUrl,
  parseOAuthScopeString,
  parseScopes,
  pkceChallengeS256,
  sha256Hex,
  verifyPkceS256,
} from '#app/lib/mcp/scopes';
import { buildSnapshotFromWireRows, prepareMutableWireRow } from '#app/lib/mcp/store.server';
import { contentName } from '#app/lib/own-course/copy';
import { courseRowId } from '#app/lib/own-course/course-row';
import { ownCourseSchema, type OwnCourse } from '#app/lib/own-course/format';
import { ownUnitId } from '#app/lib/own-course/to-unit';
import { versionLead } from '#app/lib/store/course-versions';
import { keptCourse } from '#app/lib/store/kept-course';
import { keptText } from '#app/lib/store/kept-text';
import type {
  DocumentRow,
  EntryRow,
  FavoriteRow,
  LanguageProfile,
  LearnerItem,
  NoteRow,
  PersonProfile,
} from '#app/lib/store/ports';
import { hasSeen } from '#app/lib/store/seen';
import { eventToWire, rowFromWire } from '#app/lib/store/wire-rows';
import { SYNC_COLLECTIONS, type WireRow } from '#app/lib/sync/wire';
import { createPlanner } from '#app/lib/tutor/today/create-planner';
import {
  conceptKey,
  DAY_MS,
  learningDay,
  skillKey,
  wordKey,
  type AnswerEvent,
  type CoursePack,
  type MarkEvent,
  type Unit,
} from '#app/lib/tutor/types';
import { checkRows } from '#app/middleware/sync/push-body';
import { z } from 'zod';

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function makeConcept(id: string, deLemma: string, enLemma: string, topic: Concept['topic'] = 'home'): Concept {
  return {
    id,
    topic,
    band: 1,
    pos: 'noun',
    words: {
      en: { lemma: enLemma, forms: {} },
      de: { lemma: deLemma, article: 'das', gender: 'n', forms: { pl: `${deLemma}er` } },
      es: { lemma: `${enLemma}es`, forms: {} },
      tr: { lemma: `${enLemma}tr`, forms: {} },
    },
    example: {
      en: `The ${enLemma} is here.`,
      de: `Das ${deLemma} ist hier.`,
      es: `El ${enLemma}es esta aqui.`,
      tr: `${enLemma}tr burada.`,
    },
    exampleForm: { en: enLemma, de: deLemma, es: `${enLemma}es`, tr: `${enLemma}tr` },
  };
}

function makeUnit(id: string, lang: 'de' | 'tr'): Unit {
  const text = { en: `Unit ${id}`, de: `Einheit ${id}` };
  return {
    schema: 1,
    id,
    lang,
    order: 1,
    level: 'A1',
    title: text,
    goal: text,
    requires: [],
    rule: { short: text, body: text, examples: [], contrast: {} },
    tags: [`${id}.tag`],
    vocab: ['home.house'],
    items: [
      {
        id: `${id}.g1`,
        type: 'gap',
        gloss: { en: 'house', de: 'Haus' },
        sentence: 'Das ___ ist gross.',
        accepted: ['Haus'],
        wrong: [{ answer: 'Hause', tag: `${id}.tag` }],
      },
    ],
    checks: ['schema', 'keys'],
  };
}

function makeOwnCourse(id: string, version: number, title: string): OwnCourse {
  const items = Array.from({ length: 8 }, (_, index) => ({
    id: `item0${index + 1}`,
    type: 'gap' as const,
    before: null,
    situation: null,
    meaning: `Meaning ${index + 1}`,
    why: null,
    sentence: `Ich sehe ___ Nummer ${index + 1}.`,
    hint: 'der',
    answers: ['den'],
    wrong: [{ answer: 'der', mistake: 'nom-for-acc' }],
    other: [],
  }));
  return ownCourseSchema.parse({
    schema: 1,
    kind: 'own-course',
    id,
    version,
    lang: 'de',
    explainIn: 'en',
    level: 'A1',
    title,
    goal: 'Use accusative articles with nouns.',
    name: 'Akkusativ basics',
    assumes: [],
    tags: ['accusative'],
    notHere: '',
    rough: false,
    from: null,
    parts: [
      {
        id: 'part-1',
        title: 'Part one',
        goal: 'Spot direct objects',
        rule: {
          short: 'Masculine der becomes den.',
          body: 'In the accusative case, masculine singular der changes to den.',
          table: null,
          examples: [
            { target: 'Ich sehe den Hund.', meaning: 'I see the dog.' },
            { target: 'Ich habe den Ball.', meaning: 'I have the ball.' },
          ],
          mixUp: null,
        },
        mistakes: [{ id: 'nom-for-acc', say: 'Use den after a direct object verb.' }],
        words: [{ word: 'Hund', meaning: 'dog' }],
        items,
      },
    ],
    dialogue: null,
    madeBy: {
      advanced: { via: null, model: 'test-model' },
      fast: null,
      how: 'paste',
      promptVersion: 1,
      day: '2026-12-20',
    },
    checked: {
      solvedBlind: 8,
      changed: 0,
      dropped: 0,
      checks: ['code', 'solved'],
      keptAgainst: 0,
      unfinished: [],
    },
  });
}

function makeWireRow(
  c: Exclude<WireRow['c'], 'reviews'>,
  id: string,
  payload: Extract<WireRow, { del: false }>['p'],
  stamp: { l?: number; d?: string; u?: number } = {},
): WireRow {
  return {
    c,
    id,
    l: stamp.l ?? 100,
    d: stamp.d ?? 'dev-phone',
    u: stamp.u ?? 1_700_000_000_000,
    del: false,
    p: payload,
  };
}

describe('app/lib/mcp/scopes', () => {
  it('validates, deduplicates, and parses MCP scopes and OAuth scope strings', () => {
    assert.deepEqual(MCP_SCOPES, ['curriculum:read', 'progress:read', 'practice:write', 'courses:write']);
    assert.deepEqual(
      parseScopes(['  curriculum:read ', 'progress:read', 'curriculum:read', '']),
      { ok: true, scopes: ['curriculum:read', 'progress:read'] },
    );
    assert.equal(parseScopes([]).ok, false);
    assert.equal(parseScopes(['   ']).ok, false);
    const unknown = parseScopes(['curriculum:read', 'admin:all']);
    assert.equal(unknown.ok, false);
    if (!unknown.ok) assert.match(unknown.error, /unknown scope/);

    assert.deepEqual(parseOAuthScopeString(undefined), { ok: true, scopes: [...DEFAULT_OAUTH_SCOPES] });
    assert.deepEqual(parseOAuthScopeString(null), { ok: true, scopes: [...DEFAULT_OAUTH_SCOPES] });
    assert.deepEqual(parseOAuthScopeString('   '), { ok: true, scopes: [...DEFAULT_OAUTH_SCOPES] });
    assert.deepEqual(parseOAuthScopeString('progress:read   practice:write'), {
      ok: true,
      scopes: ['progress:read', 'practice:write'],
    });
    assert.equal(parseOAuthScopeString('bogus:scope').ok, false);

    assert.equal(hasScope(['curriculum:read', 'progress:read'], 'progress:read'), true);
    assert.equal(hasScope(['curriculum:read'], 'courses:write'), false);

    assert.equal(canonicalOrigin('https://kenning.altan.fyi///'), 'https://kenning.altan.fyi');
    assert.equal(mcpResourceUrl('https://kenning.altan.fyi/'), 'https://kenning.altan.fyi/mcp');
    assert.equal(sha256Hex('hello'), sha256('hello'));
  });

  it('verifies PKCE S256 challenges strictly per RFC 7636', () => {
    const validVerifier = 'aB3_cD4-eF5.gH6~iJ7kL8mN9oP0qR1sT2uV3wX4yZ5';
    assert.equal(validVerifier.length, 43);
    const challenge = pkceChallengeS256(validVerifier);

    assert.equal(verifyPkceS256({ verifier: validVerifier, challenge }), true);
    assert.equal(verifyPkceS256({ verifier: `${validVerifier}X`, challenge }), false);
    assert.equal(verifyPkceS256({ verifier: validVerifier.slice(0, 42), challenge }), false);
    assert.equal(verifyPkceS256({ verifier: 'a'.repeat(129), challenge: pkceChallengeS256('a'.repeat(129)) }), false);
    assert.equal(
      verifyPkceS256({ verifier: `${'a'.repeat(42)}!`, challenge: pkceChallengeS256(`${'a'.repeat(42)}!`) }),
      false,
    );
    assert.equal(verifyPkceS256({ verifier: validVerifier, challenge: 'short' }), false);
  });

  it('enforces RFC 8707 resource matching with trailing-slash normalization', () => {
    const expected = 'https://kenning.altan.fyi/mcp';
    assert.equal(matchesResource({ requested: undefined, expected }), true);
    assert.equal(matchesResource({ requested: null, expected }), true);
    assert.equal(matchesResource({ requested: '   ', expected }), true);
    assert.equal(matchesResource({ requested: 'https://kenning.altan.fyi/mcp', expected }), true);
    assert.equal(matchesResource({ requested: 'https://kenning.altan.fyi/mcp/', expected }), true);
    assert.equal(matchesResource({ requested: 'https://kenning.altan.fyi/mcp/', expected: `${expected}/` }), true);
    assert.equal(matchesResource({ requested: 'https://kenning.altan.fyi/mcp?x=1', expected }), false);
    assert.equal(matchesResource({ requested: 'https://kenning.altan.fyi/mcp#frag', expected }), false);
    assert.equal(matchesResource({ requested: 'https://evil.example/mcp', expected }), false);
    assert.equal(matchesResource({ requested: 'not-a-url', expected }), false);
  });

  it('classifies private, loopback, CGNAT, metadata, and public IPv4/IPv6 addresses', () => {
    const privateIps = [
      '0.0.0.0',
      '10.0.0.1',
      '127.0.0.1',
      '100.64.0.1',
      '100.127.255.254',
      '169.254.169.254',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '192.0.2.1',
      '198.18.0.1',
      '198.19.255.255',
      '224.0.0.1',
      '240.0.0.1',
      '::',
      '::1',
      'fc00::1',
      'fd7a:115c:a1e0::1',
      'fe80::1',
      'febf::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      '::ffff:100.64.0.5',
      'not-an-ip',
    ];
    for (const ip of privateIps) {
      assert.equal(isPrivateOrReservedIp(ip), true, `expected ${ip} to be private/reserved`);
    }

    const publicIps = ['1.1.1.1', '8.8.8.8', '100.63.255.255', '100.128.0.1', '172.15.0.1', '172.32.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8'];
    for (const ip of publicIps) {
      assert.equal(isPrivateOrReservedIp(ip), false, `expected ${ip} to be public`);
    }
  });

  it('validates CIMD client ids, redirect URIs, CSP form-action sources, and MCP device ids', () => {
    assert.equal(isCimdClientId('https://client.example.com/oauth/client.json'), true);
    assert.equal(isCimdClientId('http://client.example.com/oauth/client.json'), false);
    assert.equal(isCimdClientId('https://client.example.com/'), false);
    assert.equal(isCimdClientId('https://client.example.com'), false);
    assert.equal(isCimdClientId('https://user:pass@client.example.com/client.json'), false);
    assert.equal(isCimdClientId('https://client.example.com/client.json#x'), false);
    assert.equal(isCimdClientId('https://localhost/client.json'), false);
    assert.equal(isCimdClientId('https://printer.local/client.json'), false);
    assert.equal(isCimdClientId('https://db.internal/client.json'), false);
    assert.equal(isCimdClientId('https://127.0.0.1/client.json'), false);
    assert.equal(isCimdClientId('https://169.254.169.254/latest/meta-data'), false);

    assert.equal(isAllowedRedirectUri('https://claude.ai/api/mcp/auth_callback'), true);
    assert.equal(isAllowedRedirectUri('http://127.0.0.1:4321/callback'), true);
    assert.equal(isAllowedRedirectUri('http://localhost:8080/cb'), true);
    assert.equal(isAllowedRedirectUri('http://[::1]:9000/cb'), true);
    assert.equal(isAllowedRedirectUri('cursor://anysphere.cursor-mcp/oauth/callback'), true);
    assert.equal(isAllowedRedirectUri('vscode://publisher.ext/callback'), true);

    assert.equal(isAllowedRedirectUri('http://example.com/cb'), false);
    assert.equal(isAllowedRedirectUri('https://claude.ai/cb#frag'), false);
    assert.equal(isAllowedRedirectUri('https://u:p@claude.ai/cb'), false);
    assert.equal(isAllowedRedirectUri('javascript:alert(1)'), false);
    assert.equal(isAllowedRedirectUri('data:text/html,hi'), false);
    assert.equal(isAllowedRedirectUri('file:///etc/passwd'), false);
    assert.equal(isAllowedRedirectUri('not a uri'), false);

    assert.equal(formActionSourceForRedirect('https://claude.ai/api/mcp/auth_callback'), 'https://claude.ai');
    assert.equal(formActionSourceForRedirect('http://127.0.0.1:4321/callback'), 'http://127.0.0.1:4321');
    assert.equal(formActionSourceForRedirect('cursor://anysphere.cursor-mcp/callback'), 'cursor:');
    assert.equal(formActionSourceForRedirect('http://example.com/cb'), null);

    assert.equal(mcpDeviceId('kn_pat_abc123'), 'mcp:kn_pat_abc123');
    assert.equal(mcpDeviceId('bad spaces/chars!'), 'mcp:badspaceschars');
    assert.equal(mcpDeviceId('!!!'), 'mcp:agent');
    assert.equal(mcpDeviceId('x'.repeat(80)).length, 4 + 48);
  });
});

describe('app/lib/mcp/packs.server', () => {
  const createdDirs: string[] = [];
  after(() => {
    for (const dir of createdDirs) rmSync(dir, { recursive: true, force: true });
  });

  function makeTempDir(prefix: string): string {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    createdDirs.push(dir);
    return dir;
  }

  function writeJsonPack(dir: string, fileName: string, data: CoursePack | LexiconPack | SentencePack): PackFile {
    const body = JSON.stringify(data);
    writeFileSync(join(dir, fileName), body, 'utf8');
    return { url: `/packs/${fileName}`, bytes: Buffer.byteLength(body, 'utf8'), sha256: sha256(body) };
  }

  it('degrades gracefully when packs directory or manifest.json is missing or corrupt', async () => {
    const missingDir = join(tmpdir(), `kenning-missing-${Date.now()}`);
    const missingPacks = createServerPackRegistry(missingDir);
    assert.equal(await missingPacks.getCoursePack('de'), null);
    assert.equal(await missingPacks.getLexicon(), null);
    assert.equal(await missingPacks.getSentencePack('de'), null);
    assert.equal(await missingPacks.getLanguageContent('de'), null);
    assert.deepEqual(await missingPacks.getBankSentences('de', 'Haus'), []);
    assert.deepEqual(await missingPacks.listAvailableLanguages(), []);

    const emptyDir = makeTempDir('kenning-empty-packs-');
    writeFileSync(join(emptyDir, 'manifest.json'), '{not-valid-json', 'utf8');
    const corruptPacks = createServerPackRegistry(emptyDir);
    assert.equal(await corruptPacks.getLexicon(), null);
    assert.deepEqual(await corruptPacks.listAvailableLanguages(), []);
  });

  it('lazily loads packs, caches them, and hot-reloads only changed packs on manifest swap', async () => {
    const dir = makeTempDir('kenning-packs-live-');
    const house = makeConcept('home.house', 'Haus', 'house');
    const lexiconPack: LexiconPack = { schema: 1, version: 'lex-v1', concepts: [house], phrases: [] };
    const courseDeV1: CoursePack = {
      schema: 1,
      lang: 'de',
      version: 'de-v1',
      units: [makeUnit('de.a1.01', 'de')],
      tags: [{ id: 'de.a1.01.tag', unit: 'de.a1.01', say: { en: 'Use Haus.', de: 'Nutze Haus.' } }],
      scenes: [],
    };
    const courseTrV1: CoursePack = {
      schema: 1,
      lang: 'tr',
      version: 'tr-v1',
      units: [makeUnit('tr.a1.01', 'tr')],
      tags: [{ id: 'tr.a1.01.tag', unit: 'tr.a1.01', say: { en: 'Try again.', de: 'Nochmal.' } }],
      scenes: [],
    };
    const sentencesDe: SentencePack = {
      schema: 1,
      lang: 'de',
      version: 'sent-de-v1',
      sentences: [
        {
          id: '101',
          lang: 'de',
          text: 'Das Haus ist neu.',
          author: 'alice',
          licence: 'CC BY 2.0 FR',
          concepts: ['home.house'],
          pairs: [{ lang: 'en', id: '202', text: 'The house is new.', author: 'bob', licence: 'CC BY 2.0 FR' }],
        },
      ],
    };

    const lexFile = writeJsonPack(dir, 'lexicon.11111111.json', lexiconPack);
    const deFileV1 = writeJsonPack(dir, 'course-de.11111111.json', courseDeV1);
    const trFileV1 = writeJsonPack(dir, 'course-tr.11111111.json', courseTrV1);
    const sentDeFile = writeJsonPack(dir, 'sentences-de.11111111.json', sentencesDe);

    const writeManifestAtomic = (entries: readonly PackEntry[], mtimeSeconds: number) => {
      const tmp = join(dir, '.manifest.json.part');
      const target = join(dir, 'manifest.json');
      writeFileSync(tmp, JSON.stringify({ manifestVersion: 1, generatedAt: '2026-12-26T00:00:00Z', packs: entries }), 'utf8');
      utimesSync(tmp, mtimeSeconds, mtimeSeconds);
      renameSync(tmp, target);
    };

    const lexEntry: PackEntry = {
      id: 'lexicon',
      kind: 'lexicon',
      version: 'lex-v1',
      files: [lexFile],
      requires: [],
      resumable: false,
      licence: 'MIT',
      attribution: 'Kenning',
    };
    const deEntryV1: PackEntry = {
      id: 'course-de',
      kind: 'course',
      lang: 'de',
      version: 'de-v1',
      files: [deFileV1],
      requires: ['lexicon'],
      resumable: false,
      licence: 'MIT',
      attribution: 'Kenning',
    };
    const trEntryV1: PackEntry = {
      id: 'course-tr',
      kind: 'course',
      lang: 'tr',
      version: 'tr-v1',
      files: [trFileV1],
      requires: ['lexicon'],
      resumable: false,
      licence: 'MIT',
      attribution: 'Kenning',
    };
    const sentDeEntry: PackEntry = {
      id: 'sentences-de',
      kind: 'sentences',
      lang: 'de',
      version: 'sent-de-v1',
      files: [sentDeFile],
      requires: ['lexicon'],
      resumable: false,
      licence: 'CC BY',
      attribution: 'Tatoeba',
    };
    writeManifestAtomic([lexEntry, deEntryV1, trEntryV1, sentDeEntry], 1_766_707_200);

    const registry = createServerPackRegistry(dir);
    assert.deepEqual(await registry.listAvailableLanguages(), ['de', 'tr']);

    const lex1 = await registry.getLexicon();
    const de1 = await registry.getCoursePack('de');
    const tr1 = await registry.getCoursePack('tr');
    const sent1 = await registry.getSentencePack('de');
    const contentDe1 = await registry.getLanguageContent('de');
    const contentTr1 = await registry.getLanguageContent('tr');

    assert.ok(lex1 !== null && de1 !== null && tr1 !== null && sent1 !== null && contentDe1 !== null && contentTr1 !== null);
    assert.equal(de1.version, 'de-v1');
    assert.equal(lex1.lexicon.words('Haus', 'de')[0]?.concept.id, 'home.house');

    const bank = await registry.getBankSentences('de', 'Haus');
    assert.equal(bank.length, 1);
    assert.equal(bank[0]?.target, 'Das Haus ist neu.');
    assert.equal(bank[0]?.gloss.en, 'The house is new.');
    assert.deepEqual(bank[0]?.credit, {
      target: { id: '101', author: 'alice' },
      gloss: { en: { id: '202', author: 'bob' } },
    });

    // Repeated calls reuse the exact cached object instances.
    assert.equal(await registry.getLexicon(), lex1);
    assert.equal(await registry.getCoursePack('de'), de1);
    assert.equal(await registry.getLanguageContent('de'), contentDe1);

    // Swap manifest atomically updating ONLY course-de to v2.
    const courseDeV2: CoursePack = { ...courseDeV1, version: 'de-v2' };
    const deFileV2 = writeJsonPack(dir, 'course-de.22222222.json', courseDeV2);
    const deEntryV2: PackEntry = { ...deEntryV1, version: 'de-v2', files: [deFileV2] };
    writeManifestAtomic([lexEntry, deEntryV2, trEntryV1, sentDeEntry], 1_766_707_260);

    const de2 = await registry.getCoursePack('de');
    const contentDe2 = await registry.getLanguageContent('de');
    assert.equal(de2?.version, 'de-v2');
    assert.notEqual(contentDe2, contentDe1);
    assert.equal(contentDe2?.course.state === 'ready' ? contentDe2.course.pack.version : null, 'de-v2');

    // Unchanged packs keep their exact cached references.
    assert.equal(await registry.getLexicon(), lex1);
    assert.equal(await registry.getCoursePack('tr'), tr1);
    assert.equal(await registry.getSentencePack('de'), sent1);
    assert.equal(await registry.getLanguageContent('tr'), contentTr1);
  });

  it('refuses path-traversal URLs and symlinks escaping packsDir', async () => {
    const outer = makeTempDir('kenning-packs-outer-');
    const packsDir = makeTempDir('kenning-packs-inner-');

    const secretPack: LexiconPack = { schema: 1, version: 'secret', concepts: [], phrases: [] };
    const secretBody = JSON.stringify(secretPack);
    const secretPath = join(outer, 'secret.json');
    writeFileSync(secretPath, secretBody, 'utf8');

    // Direct helper checks.
    assert.equal(resolvePackFilePath(packsDir, '/packs/../secret.json'), null);
    assert.equal(resolvePackFilePath(packsDir, '/packs/%2e%2e/secret.json'), null);
    assert.equal(resolvePackFilePath(packsDir, '/packs/..%2fsecret.json'), null);
    assert.equal(resolvePackFilePath(packsDir, '/packs/sub/../../secret.json'), null);
    assert.equal(resolvePackFilePath(packsDir, '/packs/\\..\\secret.json'), null);
    assert.equal(resolvePackFilePath(packsDir, '/etc/passwd'), null);
    assert.equal(resolvePackFilePath(packsDir, '/packs/foo\u0000.json'), null);
    assert.ok(resolvePackFilePath(packsDir, '/packs/lexicon.12345678.json') !== null);

    // Symlink inside packsDir pointing outside packsDir must be refused even though manifest accepts the filename.
    symlinkSync(secretPath, join(packsDir, 'escaped.12345678.json'));
    const manifestEntries = [
      {
        id: 'lexicon',
        kind: 'lexicon',
        version: 'v1',
        files: [{ url: '/packs/escaped.12345678.json', bytes: Buffer.byteLength(secretBody), sha256: sha256(secretBody) }],
        requires: [],
        resumable: false,
        licence: 'MIT',
        attribution: 'Test',
      },
      {
        id: 'course-de',
        kind: 'course',
        lang: 'de',
        version: 'v1',
        files: [{ url: '/packs/%2e%2e/secret.json', bytes: Buffer.byteLength(secretBody), sha256: sha256(secretBody) }],
        requires: [],
        resumable: false,
        licence: 'MIT',
        attribution: 'Test',
      },
    ];
    writeFileSync(
      join(packsDir, 'manifest.json'),
      JSON.stringify({ manifestVersion: 1, generatedAt: '2026-12-26T00:00:00Z', packs: manifestEntries }),
      'utf8',
    );

    const registry = createServerPackRegistry(packsDir);
    assert.equal(await registry.getLexicon(), null);
    assert.equal(await registry.getCoursePack('de'), null);
  });
});

describe('app/lib/mcp/store.server', () => {
  it('folds snapshot rows, ignores corrupt/deleted rows, extracts own parts and weak error tags', async () => {
    const now = Date.UTC(2026, 11, 26, 12, 0, 0);
    const today = learningDay(now, 0);

    const person: PersonProfile = { id: 'me', kind: 'person', activeLang: 'de', explainIn: 'en', lookupsIn: true };
    const deProfile: LanguageProfile = {
      id: 'de',
      kind: 'language',
      glossLang: 'en',
      size: 'normal',
      source: 'own',
      startUnit: null,
    };
    const item: LearnerItem = {
      id: 'i:de:en:Hund',
      lang: 'de',
      lemma: 'Hund',
      glossLang: 'en',
      gloss: 'dog',
      glossSource: 'list',
      conceptId: 'animal.dog',
      source: 'looked-up',
      entryId: 'h:1',
      context: 'Der Hund schlaeft.',
      contextGloss: 'The dog sleeps.',
      contextForm: 'Hund',
      addedAt: now - 3 * DAY_MS,
      lookups: 2,
      lastLookupAt: now - DAY_MS,
    };
    const favorite: FavoriteRow = {
      id: 'f:de:en:Hund',
      headwordId: null,
      senseId: null,
      lemma: 'Hund',
      translationSnapshot: 'dog',
      from: 'de',
      to: 'en',
    };
    const ownCourse = makeOwnCourse('abcd1234efgh5678', 1, 'Accusative Drill');
    const courseDoc: DocumentRow = {
      id: courseRowId(ownCourse.id),
      kind: 'own-course',
      at: now - 2 * DAY_MS,
      title: ownCourse.title,
      from: ownCourse.lang,
      to: ownCourse.explainIn,
      body: ownCourse,
      origin: { from: 'pasted' },
    };
    const historyRow: EntryRow = {
      id: 'h:1',
      day: '2026-12-25',
      at: now - DAY_MS,
      query: 'Der Hund schlaeft.',
      from: 'de',
      to: 'en',
      headwordId: null,
      translation: 'The dog sleeps.',
    };

    const deSkill = skillKey('de', 'de.a1.01');
    const trSkill = skillKey('tr', 'tr.a1.01');
    const dogCardKey = conceptKey({ conceptId: 'animal.dog', lang: 'de', direction: 'p' });

    const events: (AnswerEvent | MarkEvent)[] = [
      {
        id: 'ev-miss-1',
        kind: 'answer',
        itemKey: deSkill,
        at: now - 2 * DAY_MS,
        day: today - 2,
        deviceId: 'dev-1',
        exercise: 'gap',
        exerciseId: 'g1',
        verdict: 'miss',
        rating: 'again',
        hintUsed: false,
        retry: false,
        errorTag: 'de.case.acc',
      },
      {
        id: 'ev-miss-2',
        kind: 'answer',
        itemKey: deSkill,
        at: now - DAY_MS,
        day: today - 1,
        deviceId: 'dev-1',
        exercise: 'gap',
        exerciseId: 'g2',
        verdict: 'miss',
        rating: 'again',
        hintUsed: false,
        retry: false,
        errorTag: 'de.case.acc',
      },
      // Retry must not be counted in weakErrorTags.
      {
        id: 'ev-retry',
        kind: 'answer',
        itemKey: deSkill,
        at: now - DAY_MS + 1000,
        day: today - 1,
        deviceId: 'dev-1',
        exercise: 'gap',
        exerciseId: 'g2',
        verdict: 'miss',
        rating: 'again',
        hintUsed: false,
        retry: true,
        errorTag: 'de.case.acc',
      },
      // Voided answer must not be counted.
      {
        id: 'ev-voided',
        kind: 'answer',
        itemKey: deSkill,
        at: now - DAY_MS,
        day: today - 1,
        deviceId: 'dev-1',
        exercise: 'gap',
        exerciseId: 'g3',
        verdict: 'miss',
        rating: 'again',
        hintUsed: false,
        retry: false,
        errorTag: 'de.voided.tag',
      },
      {
        id: 'ev-void-mark',
        kind: 'void',
        itemKey: deSkill,
        at: now - DAY_MS + 2000,
        day: today - 1,
        deviceId: 'dev-1',
        ref: 'ev-voided',
      },
      // Old miss outside 14-day window must not be counted.
      {
        id: 'ev-old',
        kind: 'answer',
        itemKey: deSkill,
        at: now - 20 * DAY_MS,
        day: today - 20,
        deviceId: 'dev-1',
        exercise: 'gap',
        exerciseId: 'g4',
        verdict: 'miss',
        rating: 'again',
        hintUsed: false,
        retry: false,
        errorTag: 'de.old.tag',
      },
      // Different language tag must not leak into 'de'.
      {
        id: 'ev-tr',
        kind: 'answer',
        itemKey: trSkill,
        at: now - DAY_MS,
        day: today - 1,
        deviceId: 'dev-1',
        exercise: 'gap',
        exerciseId: 'g5',
        verdict: 'miss',
        rating: 'again',
        hintUsed: false,
        retry: false,
        errorTag: 'tr.vowel.harmony',
      },
      // Future-dated answer from a skewed clock must be clamped by notAhead.
      {
        id: 'ev-future-1',
        kind: 'answer',
        itemKey: dogCardKey,
        at: now - 5 * DAY_MS,
        day: today - 5,
        deviceId: 'dev-1',
        exercise: 'recall',
        exerciseId: null,
        verdict: 'correct',
        rating: 'good',
        hintUsed: false,
        retry: false,
      },
      {
        id: 'ev-future-2',
        kind: 'answer',
        itemKey: dogCardKey,
        at: now + 10 * DAY_MS,
        day: today + 10,
        deviceId: 'dev-skew',
        exercise: 'recall',
        exerciseId: null,
        verdict: 'correct',
        rating: 'good',
        hintUsed: false,
        retry: false,
      },
    ];

    const wireRows: WireRow[] = [
      makeWireRow('profile', person.id, {
        kind: person.kind,
        activeLang: person.activeLang,
        explainIn: person.explainIn,
        lookupsIn: person.lookupsIn,
      }),
      makeWireRow('profile', deProfile.id, {
        kind: deProfile.kind,
        glossLang: deProfile.glossLang,
        size: deProfile.size,
        source: deProfile.source,
        startUnit: deProfile.startUnit,
      }),
      makeWireRow('items', item.id, {
        lang: item.lang,
        lemma: item.lemma,
        glossLang: item.glossLang,
        gloss: item.gloss,
        glossSource: item.glossSource,
        conceptId: item.conceptId,
        source: item.source,
        entryId: item.entryId,
        context: item.context,
        contextGloss: item.contextGloss,
        contextForm: item.contextForm,
        addedAt: item.addedAt,
        lookups: item.lookups,
        lastLookupAt: item.lastLookupAt,
      }),
      // Corrupt item row should be ignored without crashing.
      makeWireRow('items', 'i:corrupt', { bad: true }),
      // Deleted tombstone should be ignored.
      { c: 'favorites', id: 'f:deleted', l: 200, d: 'dev-1', u: now, del: true, p: null },
      makeWireRow('favorites', favorite.id, {
        headwordId: favorite.headwordId,
        senseId: favorite.senseId,
        lemma: favorite.lemma,
        translationSnapshot: favorite.translationSnapshot,
        from: favorite.from,
        to: favorite.to,
      }),
      makeWireRow('documents', courseDoc.id, {
        kind: courseDoc.kind,
        at: courseDoc.at,
        title: courseDoc.title,
        from: courseDoc.from,
        to: courseDoc.to,
        body: courseDoc.body,
        origin: { from: 'pasted' },
      }),
      ...events.map((event) => eventToWire(event)),
    ];

    let historyCalls = 0;
    const snapshot = buildSnapshotFromWireRows({
      rows: wireRows,
      now,
      getHistory: async (id) => {
        historyCalls += 1;
        return id === historyRow.id
          ? { ...historyRow, lamport: 10, deviceId: 'dev-1', updatedAt: historyRow.at, deleted: false }
          : null;
      },
    });

    assert.equal(snapshot.personProfile()?.activeLang, 'de');
    assert.equal(snapshot.languageProfile('de')?.glossLang, 'en');
    assert.equal(snapshot.languageProfile('tr'), null);
    assert.equal(snapshot.items.length, 1);
    assert.equal(snapshot.favorites.length, 1);

    // Own courses and ownPartsFor match shelf.ts conversion.
    assert.equal(snapshot.ownCourses('de').length, 1);
    assert.equal(snapshot.ownCourses('tr').length, 0);
    assert.equal(snapshot.ownCourseById(ownCourse.id)?.course.title, 'Accusative Drill');
    const ownParts = snapshot.ownPartsFor('de');
    assert.equal(ownParts.units.length, 1);
    assert.equal(ownParts.units[0]?.id, ownUnitId(ownCourse.id, 'part-1'));
    assert.equal(ownParts.tags.length, 1);
    assert.equal(ownParts.tags[0]?.id, `${ownUnitId(ownCourse.id, 'part-1')}:nom-for-acc`);

    // Weak error tags filter by language, window, live status, and non-retry.
    assert.deepEqual(snapshot.weakErrorTags('de', 14), [
      { tag: 'de.case.acc', count: 2, lastAt: now - DAY_MS },
    ]);
    assert.deepEqual(snapshot.weakErrorTags('tr', 14), [
      { tag: 'tr.vowel.harmony', count: 1, lastAt: now - DAY_MS },
    ]);

    // Future-dated review was clamped to the last plausible day (today - 5), not today + 10.
    const dogCard = snapshot.cards.get(dogCardKey);
    assert.ok(dogCard !== undefined);
    assert.equal(dogCard.lastDay, today - 5);

    // Lazy history lookup runs only when requested.
    assert.equal(historyCalls, 0);
    const loadedEntry = await snapshot.plannerStore.rows.history.get('h:1');
    assert.equal(loadedEntry?.query, 'Der Hund schlaeft.');
    assert.equal(historyCalls, 1);
    assert.equal(await snapshot.plannerStore.kv.get('deviceId'), undefined);
  });

  it('prepares mutable wire rows with own-course version/before, text seen chains, local stripping, and confirmed lamport', () => {
    const now = 1_766_750_000_000;
    const oldCourse = makeOwnCourse('abcd1234efgh5678', 3, 'Old Title');
    const editedCourse = makeOwnCourse('abcd1234efgh5678', 2, 'New Title');

    const previousBefore = Array.from({ length: 42 }, (_, index) => `prev${String(index).padStart(4, '0')}`);
    const existingCourseRow = {
      lamport: 500,
      deviceId: 'phone-1',
      deleted: false,
      payload: {
        kind: 'own-course',
        at: now - 5000,
        title: oldCourse.title,
        from: oldCourse.lang,
        to: oldCourse.explainIn,
        body: oldCourse,
        origin: { from: 'pasted' },
        before: previousBefore,
      },
      seen: null,
    };

    const incomingDoc: DocumentRow = {
      id: courseRowId(editedCourse.id),
      kind: 'own-course',
      at: now,
      title: editedCourse.title,
      from: editedCourse.lang,
      to: editedCourse.explainIn,
      body: editedCourse,
      origin: { from: 'pasted' },
    };

    const preparedCourse = prepareMutableWireRow({
      collection: 'documents',
      row: incomingDoc,
      deviceId: 'mcp:test',
      now,
      existing: existingCourseRow,
    });
    const sentRowSchema = z.looseObject({ c: z.enum(SYNC_COLLECTIONS), id: z.string() });
    assert.deepEqual(checkRows([sentRowSchema.parse(preparedCourse.wire)]).rejected, []);
    assert.equal(preparedCourse.lamport, Math.floor(now / 1000));
    assert.equal(preparedCourse.wire.del, false);
    if (!preparedCourse.wire.del) {
      const body = preparedCourse.wire.p.body;
      assert.ok(body !== null && body instanceof Object && !Array.isArray(body));
      assert.equal(body.version, 4);
      const before = preparedCourse.wire.p.before;
      assert.ok(Array.isArray(before));
      assert.equal(before.length, 40);
      assert.equal(before[0], contentName(oldCourse));
    }

    // Device merge rules (course-versions.ts and kept-course.ts) accept the server write without forking a copy.
    const existingCourseWire: WireRow = {
      c: 'documents',
      id: incomingDoc.id,
      l: existingCourseRow.lamport,
      d: existingCourseRow.deviceId,
      u: now - 5000,
      del: false,
      p: existingCourseRow.payload,
    };
    const loserCourseSaved = rowFromWire(existingCourseWire);
    const winnerCourseSaved = rowFromWire(preparedCourse.wire);
    assert.ok(versionLead(winnerCourseSaved, loserCourseSaved) > 0);
    assert.equal(keptCourse({ winner: winnerCourseSaved, loser: loserCourseSaved }), null);

    // Notes populate `seen` from existing stamp + seen so synced browsers do not fork kept:* notes.
    const noteRow: NoteRow = {
      id: 'n:1',
      headwordId: null,
      text: 'Updated note\u0000text',
    };
    const noteExistingLamport = Math.floor(now / 1000) + 10;
    const preparedNote = prepareMutableWireRow({
      collection: 'notes',
      row: noteRow,
      deviceId: 'mcp:test',
      now,
      existing: {
        lamport: noteExistingLamport,
        deviceId: 'phone-1',
        deleted: false,
        payload: { headwordId: null, text: 'Old note' },
        seen: { 'tablet-2': [42] },
      },
    });
    assert.deepEqual(checkRows([sentRowSchema.parse(preparedNote.wire)]).rejected, []);
    assert.equal(preparedNote.lamport, noteExistingLamport + 1);
    assert.ok(preparedNote.wire.s !== undefined);
    assert.equal(hasSeen(preparedNote.wire.s, { lamport: noteExistingLamport, deviceId: 'phone-1' }), true);
    assert.equal(hasSeen(preparedNote.wire.s, { lamport: 42, deviceId: 'tablet-2' }), true);
    assert.equal(preparedNote.wire.del, false);
    if (!preparedNote.wire.del) {
      assert.equal(preparedNote.wire.p.text, 'Updated notetext');
    }
    const existingNoteSaved = rowFromWire({
      c: 'notes',
      id: 'n:1',
      l: noteExistingLamport,
      d: 'phone-1',
      u: now - 1000,
      del: false,
      p: { headwordId: null, text: 'Old note' },
      s: { 'tablet-2': [42] },
    });
    const winnerNoteSaved = rowFromWire(preparedNote.wire);
    assert.equal(keptText({ collection: 'notes', winner: winnerNoteSaved, loser: existingNoteSaved }), null);

    // `local` dictionary text is always stripped before wire serialization.
    const itemWithLocal: LearnerItem = {
      id: 'i:de:en:Tisch',
      lang: 'de',
      lemma: 'Tisch',
      glossLang: 'en',
      gloss: 'table',
      glossSource: 'list',
      conceptId: null,
      source: 'looked-up',
      entryId: null,
      context: null,
      contextGloss: null,
      contextForm: null,
      addedAt: now,
      lookups: 1,
      lastLookupAt: now,
      local: { gloss: 'private wikdict gloss' },
    };
    const preparedItem = prepareMutableWireRow({
      collection: 'items',
      row: itemWithLocal,
      deviceId: 'mcp:test',
      now,
      existing: null,
    });
    assert.deepEqual(checkRows([sentRowSchema.parse(preparedItem.wire)]).rejected, []);
    assert.equal(preparedItem.wire.del, false);
    if (!preparedItem.wire.del) {
      assert.equal(Object.hasOwn(preparedItem.wire.p, 'local'), false);
    }
  });

  it('plans accurately across UTC+12 vs UTC-8 timezone rollover using createPlanner and offsetMinutes', async () => {
    // 2026-12-26T10:00:00Z:
    // - In UTC+12 (+720 min): local time is 2026-12-26 22:00 (after 04:00 rollover -> day D)
    // - In UTC-8 (-480 min):  local time is 2026-12-26 02:00 (before 04:00 rollover -> day D - 1)
    const instant = Date.UTC(2026, 11, 26, 10, 0, 0);
    const utcPlus12Day = learningDay(instant, 720);
    const utcMinus8Day = learningDay(instant, -480);
    assert.equal(utcPlus12Day - utcMinus8Day, 1);

    const key = wordKey({ lang: 'de', lemma: 'Tisch', glossLang: 'en', direction: 'r' });
    const person: PersonProfile = { id: 'me', kind: 'person', activeLang: 'de', explainIn: 'en', lookupsIn: true };
    const profile: LanguageProfile = {
      id: 'de',
      kind: 'language',
      glossLang: 'en',
      size: 'normal',
      source: 'own',
      startUnit: null,
    };
    const item: LearnerItem = {
      id: 'i:de:en:Tisch',
      lang: 'de',
      lemma: 'Tisch',
      glossLang: 'en',
      gloss: 'table',
      glossSource: 'own',
      conceptId: null,
      source: 'looked-up',
      entryId: null,
      context: null,
      contextGloss: null,
      contextForm: null,
      addedAt: instant - 5 * DAY_MS,
      lookups: 1,
      lastLookupAt: instant - 5 * DAY_MS,
    };

    // A miss on `utcMinus8Day` (rating 'again') schedules the card due on `utcMinus8Day + 1 === utcPlus12Day`.
    const missYesterday: AnswerEvent = {
      id: 'ev-tz-1',
      kind: 'answer',
      itemKey: key,
      at: instant - 12 * 3_600_000,
      day: utcMinus8Day,
      deviceId: 'dev-1',
      exercise: 'recall',
      exerciseId: null,
      verdict: 'miss',
      rating: 'again',
      hintUsed: false,
      retry: false,
    };

    const rows: WireRow[] = [
      makeWireRow('profile', person.id, {
        kind: person.kind,
        activeLang: person.activeLang,
        explainIn: person.explainIn,
        lookupsIn: person.lookupsIn,
      }),
      makeWireRow('profile', profile.id, {
        kind: profile.kind,
        glossLang: profile.glossLang,
        size: profile.size,
        source: profile.source,
        startUnit: profile.startUnit,
      }),
      makeWireRow('items', item.id, {
        lang: item.lang,
        lemma: item.lemma,
        glossLang: item.glossLang,
        gloss: item.gloss,
        glossSource: item.glossSource,
        conceptId: item.conceptId,
        source: item.source,
        entryId: item.entryId,
        context: item.context,
        contextGloss: item.contextGloss,
        contextForm: item.contextForm,
        addedAt: item.addedAt,
        lookups: item.lookups,
        lastLookupAt: item.lastLookupAt,
      }),
      eventToWire(missYesterday),
    ];

    const snapshot = buildSnapshotFromWireRows({ rows, now: instant });
    const folded = snapshot.cards.get(key);
    assert.ok(folded !== undefined);
    assert.equal(folded.dueDay, utcPlus12Day);

    const buildTime = instant - 10 * DAY_MS;
    const plannerPlus12 = createPlanner({
      store: snapshot.plannerStore,
      buildTime,
      offsetMinutes: 720,
      course: async () => null,
      topicWords: async () => [],
      lemmaOf: async () => null,
      bankSentences: async () => [],
    });
    const plannerMinus8 = createPlanner({
      store: snapshot.plannerStore,
      buildTime,
      offsetMinutes: -480,
      course: async () => null,
      topicWords: async () => [],
      lemmaOf: async () => null,
      bankSentences: async () => [],
    });

    const todayPlus12 = await plannerPlus12.planToday(instant);
    const todayMinus8 = await plannerMinus8.planToday(instant);

    assert.equal(todayPlus12.card.day, utcPlus12Day);
    assert.equal(todayMinus8.card.day, utcMinus8Day);

    // At UTC+12, the card due on utcPlus12Day is due right now.
    assert.ok(todayPlus12.full.dueShown >= 1);
    assert.ok(todayPlus12.full.steps.some((step) => step.kind === 'review-word' && step.itemKey === key));

    // At UTC-8 (2:00 AM local, before 04:00 rollover), it is still utcMinus8Day so the card is not due yet.
    assert.equal(todayMinus8.full.dueShown, 0);
    assert.equal(
      todayMinus8.full.steps.some((step) => step.kind === 'review-word' && step.itemKey === key),
      false,
    );
  });
});
