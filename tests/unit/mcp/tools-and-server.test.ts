/**
 * Unit and HTTP tests for Kenning's hosted MCP tools, resources, prompts,
 * stateless Streamable HTTP transport (`/mcp` and `/mcp/public`), scope guards,
 * voice-mode grading, and audit logging.
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import express, { type Express } from 'express';
import { z } from 'zod';

import { buildLanguageContent } from '#app/components/practice/content/language-content';
import { readTutorNote } from '#app/lib/ai/tutor/notes';
import type { Concept, LexiconPack, SentencePack } from '#app/lib/dictionary/contracts';
import { createLexicon } from '#app/lib/dictionary/lexicon';
import { jsonValueSchema, type JsonObject } from '#app/lib/json';
import type { ServerPackRegistry } from '#app/lib/mcp/packs.server';
import { MCP_SCOPES, type McpScope } from '#app/lib/mcp/scopes';
import { createMcpRouter, type McpRouterDeps } from '#app/lib/mcp/server.server';
import { buildSnapshotFromWireRows, prepareMutableWireRow } from '#app/lib/mcp/store.server';
import type { ResolvedBearerToken } from '#app/lib/mcp/tokens.server';
import { courseRowId } from '#app/lib/own-course/course-row';
import { ownCourseSchema, type OwnCourse } from '#app/lib/own-course/format';
import type { CourseCard, PublicCourse } from '#app/lib/shared-courses/contract';
import {
  learnerItemId,
  type LanguageProfile,
  type LearnerItem,
  type PersonProfile,
  type RowCollection,
  type Rows,
} from '#app/lib/store/ports';
import { rowSchemas } from '#app/lib/store/row-schemas';
import { eventToWire } from '#app/lib/store/wire-rows';
import type { WireRow } from '#app/lib/sync/wire';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import {
  conceptKey,
  DAY_MS,
  learningDay,
  skillKey,
  type AnswerEvent,
  type Card,
  type CoursePack,
  type ReviewEvent,
} from '#app/lib/tutor/types';
import { resetRateLimits } from '#app/middleware/rate-limit';
import type { McpAuditOutcome } from '#drizzle/schema';
import { listening } from '../shell/listen';

const TEST_APP_URL = 'https://kenning.altan.fyi/';
const FIXED_NOW = Date.UTC(2026, 11, 29, 12, 0, 0);
const FIXED_BUILD_TIME = Date.UTC(2026, 11, 1, 0, 0, 0);
const TODAY = learningDay(FIXED_NOW, 0);

const jsonObjectSchema = z.record(z.string(), jsonValueSchema);

function asJsonObj(value: PersonProfile | LanguageProfile | LearnerItem | OwnCourse): JsonObject {
  return jsonObjectSchema.parse(JSON.parse(JSON.stringify(value)));
}

const rpcResponseSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.number(), z.string(), z.null()]).optional(),
  result: jsonValueSchema.optional(),
  error: z.object({ code: z.number(), message: z.string() }).optional(),
});

const toolCallResultSchema = z.object({
  isError: z.boolean().optional(),
  content: z.array(z.object({ type: z.string(), text: z.string() })),
  structuredContent: z.record(z.string(), jsonValueSchema).optional(),
});

interface AuditEntry {
  userId: number;
  tokenId: string;
  toolName: string;
  outcome: McpAuditOutcome;
}

interface TestHarness {
  app: Express;
  wireRows: WireRow[];
  appendedEvents: ReviewEvent[];
  upsertedRows: { collection: RowCollection; row: Rows[RowCollection] }[];
  auditLogs: AuditEntry[];
  setEnabled: (enabled: boolean) => void;
}

function makeConcept(input: {
  id: string;
  topic: Concept['topic'];
  en: string;
  de: string;
  tr: string;
  es: string;
  deArticle?: string;
  deGender?: 'm' | 'f' | 'n';
  trForms?: Record<string, string>;
}): Concept {
  return {
    id: input.id,
    topic: input.topic,
    band: 1,
    pos: 'noun',
    words: {
      en: { lemma: input.en, forms: {} },
      de: {
        lemma: input.de,
        article: input.deArticle,
        gender: input.deGender,
        forms: {},
      },
      es: { lemma: input.es, forms: {} },
      tr: { lemma: input.tr, forms: input.trForms ?? {} },
    },
    example: {
      en: `The ${input.en} is here.`,
      de: `${input.deArticle ? `${input.deArticle} ` : ''}${input.de} ist hier.`,
      es: `${input.es} esta aqui.`,
      tr: `${input.tr} burada.`,
    },
    exampleForm: {
      en: input.en,
      de: input.de,
      es: input.es,
      tr: input.tr,
    },
  };
}

function makeSyntheticPacks(): ServerPackRegistry {
  const concepts: Concept[] = [
    makeConcept({
      id: 'stop.bus',
      topic: 'town',
      en: 'bus stop',
      de: 'Haltestelle',
      deArticle: 'die',
      deGender: 'f',
      es: 'parada',
      tr: 'durak',
      trForms: { 'dat.sg': 'durağ|a|', 'loc.sg': 'durak|ta|' },
    }),
    makeConcept({
      id: 'child',
      topic: 'people',
      en: 'child',
      de: 'Kind',
      deArticle: 'das',
      deGender: 'n',
      es: 'nino',
      tr: 'çocuk',
      trForms: { pl: 'çocuk|lar|' },
    }),
    makeConcept({
      id: 'tea',
      topic: 'food',
      en: 'tea',
      de: 'Tee',
      deArticle: 'der',
      deGender: 'm',
      es: 'te',
      tr: 'çay',
      trForms: { 'acc.sg': 'çay|ı|' },
    }),
  ];

  const lexiconPack: LexiconPack = {
    schema: 1,
    version: '1.0.0-test',
    concepts,
    phrases: [
      {
        id: 'cafe.bill',
        topic: 'food',
        texts: {
          en: [{ text: 'The bill, please.' }],
          de: [{ text: 'Die Rechnung, bitte.' }],
          es: [{ text: 'La cuenta, por favor.' }],
          tr: [{ text: 'Hesap lütfen.' }],
        },
      },
    ],
  };

  const trCourse: CoursePack = {
    schema: 1,
    lang: 'tr',
    version: '1.0.0-test',
    units: [
      {
        schema: 1,
        id: 'tr.a1.01',
        lang: 'tr',
        order: 1,
        level: 'A1',
        title: { en: 'Dative direction (-e / -a)', de: 'Dativ Richtung (-e / -a)' },
        goal: { en: 'Say where you are going', de: 'Sagen, wohin man geht' },
        requires: [],
        rule: {
          short: {
            en: 'Add -a or -e for direction; final k softens to ğ.',
            de: 'Füge -a oder -e für die Richtung an; k wird zu ğ.',
          },
          body: {
            en: 'Turkish uses the dative ending -a/-e for motion toward a place. Final k softens to ğ before a vowel.',
            de: 'Türkisch nutzt den Dativ -a/-e für Bewegung wohin. Ein k am Ende wird vor Vokal zu ğ.',
          },
          table: {
            head: [
              { en: 'Base', de: 'Grundform' },
              { en: 'Dative', de: 'Dativ' },
            ],
            rows: [['durak', 'durağ|a|']],
          },
          examples: [
            {
              target: 'Durağ|a| gidiyorum.',
              gloss: { en: 'I am going to the bus stop.', de: 'Ich gehe zur Haltestelle.' },
            },
          ],
          contrast: {
            en: {
              en: 'Unlike English "to", Turkish attaches the direction to the end of the noun.',
              de: 'Anders als im Englischen hängt das Türkische die Richtung an das Nomen.',
            },
          },
        },
        tags: ['tr.case.loc-for-dat'],
        vocab: ['stop.bus', 'child'],
        triggers: { slots: ['dat.sg'], words: ['durak'] },
        items: [
          {
            id: 'tr.a1.01.g1',
            type: 'gap',
            gloss: { en: 'I am going to the bus stop.', de: 'Ich gehe zur Haltestelle.' },
            sentence: '___ gidiyorum.',
            cue: 'durak',
            whole: true,
            accepted: ['durağa'],
            wrong: [{ answer: 'durakta', tag: 'tr.case.loc-for-dat' }],
            why: {
              en: 'Motion toward uses dative durağa, not locative durakta.',
              de: 'Bewegung wohin verlangt den Dativ durağa, nicht den Lokativ durakta.',
            },
          },
          {
            id: 'tr.a1.01.c1',
            type: 'choose',
            gloss: { en: 'to the bus stop', de: 'zur Haltestelle' },
            sentence: 'Ben ___ gidiyorum.',
            accepted: ['durağa'],
            wrong: [
              { answer: 'durakta', tag: 'tr.case.loc-for-dat' },
              { answer: 'duraktan', tag: 'tr.case.loc-for-dat' },
            ],
          },
        ],
        checks: ['schema', 'keys'],
      },
    ],
    tags: [
      {
        id: 'tr.case.loc-for-dat',
        unit: 'tr.a1.01',
        say: {
          en: '-da/-ta means at a place; use -a/-e for movement toward a place.',
          de: '-da/-ta heißt an einem Ort; nutze -a/-e für Bewegung wohin.',
        },
      },
    ],
    scenes: [
      {
        schema: 1,
        id: 'tr.scene.cafe',
        lang: 'tr',
        level: 'A1',
        after: 'tr.a1.01',
        title: { en: 'At the tea garden', de: 'Im Teegarten' },
        setting: { en: 'Order tea and ask for the bill.', de: 'Tee bestellen und die Rechnung verlangen.' },
        partner: {
          name: 'Deniz',
          who: { en: 'Tea waiter', de: 'Kellner im Teegarten' },
          address: 'siz',
        },
        goals: [
          {
            id: 'order-tea',
            say: { en: 'Order tea', de: 'Tee bestellen' },
            phrases: ['* çay*', 'çay lütfen'],
            model: 'İki çay lütfen.',
            gloss: { en: 'Two teas, please.', de: 'Zwei Tee, bitte.' },
          },
          {
            id: 'ask-bill',
            say: { en: 'Ask for the bill', de: 'Nach der Rechnung fragen' },
            phrases: ['hesap*', 'hesabı*'],
            model: 'Hesap lütfen.',
            gloss: { en: 'The bill, please.', de: 'Die Rechnung, bitte.' },
          },
        ],
        turns: [],
        talk: {
          role: 'Çay bahçesinde garson',
          facts: ['Bir çay 25 lira.', 'Simit bugün taze.'],
          knows: ['Kahve de var.', 'Su 10 lira.'],
          lines: ['Buyurun, ne alırsınız?', 'Hemen getiriyorum.', 'Afiyet olsun.'],
          unknown: 'Bunu bilmiyorum, üzgünüm.',
          opening: 'Hoş geldiniz! Ne alırsınız?',
          close: 'Teşekkürler, yine bekleriz!',
          maxTurns: 8,
        },
      },
    ],
    teacherNotes: {
      'unit:tr.a1.01': {
        en: 'Notice how durak softens k to ğ before -a.',
        de: 'Achte darauf, wie durak das k vor -a zu ğ erweicht.',
      },
      'word:stop.bus': {
        en: 'Always softens final k before vowel suffixes: durak -> durağa.',
        de: 'Erweicht das finale k vor Vokalsuffixen: durak -> durağa.',
      },
    },
  };

  const trSentences: SentencePack = {
    schema: 1,
    lang: 'tr',
    version: '1.0.0-test',
    sentences: [
      {
        id: '9001',
        lang: 'tr',
        text: 'Durağa gidiyorum.',
        author: 'tester',
        licence: 'CC-BY 2.0',
        concepts: ['stop.bus'],
        pairs: [{ lang: 'en', id: '9002', text: 'I am going to the bus stop.', author: 'tester', licence: 'CC-BY 2.0' }],
      },
    ],
  };

  const lexicon = createLexicon(lexiconPack);
  const loadedLexicon = { pack: lexiconPack, lexicon };
  const trContent = buildLanguageContent({
    lang: 'tr',
    course: { state: 'ready', pack: trCourse },
    concepts,
    sentencesWith: async () => [],
  });

  return {
    getCoursePack: async (lang) => (lang === 'tr' ? trCourse : null),
    getLexicon: async () => loadedLexicon,
    getSentencePack: async (lang) => (lang === 'tr' ? trSentences : null),
    getLanguageContent: async (lang) => (lang === 'tr' ? trContent : null),
    getBankSentences: async () => [],
    listAvailableLanguages: async () => ['tr'],
  };
}

function makeValidOwnCourse(id = 'abcdefghijklmnop', version = 1): OwnCourse {
  const items = Array.from({ length: 8 }, (_, index) => ({
    id: `item0${index + 1}`,
    type: 'gap' as const,
    before: null,
    situation: null,
    meaning: `I drink tea ${index + 1}.`,
    why: null,
    sentence: `Ben ___ içiyorum ${index + 1}.`,
    hint: null,
    answers: ['çay'],
    wrong: [{ answer: 'kahve', mistake: 'wrong-drink' }],
    other: [],
  }));
  return ownCourseSchema.parse({
    schema: 1,
    kind: 'own-course',
    id,
    version,
    lang: 'tr',
    explainIn: 'en',
    level: 'A1',
    title: 'Ordering Drinks',
    goal: 'Order everyday drinks politely in Turkish.',
    name: 'Cafe drink orders',
    assumes: [],
    tags: ['cafe', 'drinks'],
    notHere: '',
    rough: false,
    from: null,
    parts: [
      {
        id: 'part-1',
        title: 'Tea and coffee',
        goal: 'Order tea cleanly',
        rule: {
          short: 'Use çay for tea and kahve for coffee.',
          body: 'In Turkish cafes, say çay for tea and kahve for coffee.',
          table: null,
          examples: [
            { target: 'Bir çay lütfen.', meaning: 'One tea, please.' },
            { target: 'Bir kahve lütfen.', meaning: 'One coffee, please.' },
          ],
          mixUp: null,
        },
        mistakes: [{ id: 'wrong-drink', say: 'That is coffee, not tea.' }],
        words: [
          { word: 'çay', meaning: 'tea' },
          { word: 'kahve', meaning: 'coffee' },
        ],
        items,
      },
    ],
    dialogue: null,
    madeBy: {
      advanced: { via: null, model: 'test-agent' },
      fast: null,
      how: 'run',
      promptVersion: 1,
      day: '2026-12-29',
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
): WireRow {
  return { c, id, l: 100, d: 'dev-phone', u: FIXED_NOW - DAY_MS, del: false, p: payload };
}

function buildTestHarness(options?: {
  tokens?: Record<string, ResolvedBearerToken>;
  initialRows?: WireRow[];
  sharedCourses?: PublicCourse[];
}): TestHarness {
  let enabled = true;
  let seq = 10;
  const packs = makeSyntheticPacks();

  const person: PersonProfile = {
    id: 'me',
    kind: 'person',
    activeLang: 'tr',
    explainIn: 'en',
    lookupsIn: true,
  };
  const trProfile: LanguageProfile = {
    id: 'tr',
    kind: 'language',
    glossLang: 'en',
    size: 'normal',
    source: 'course',
    startUnit: 'tr.a1.01',
  };
  const childRow: LearnerItem = {
    id: learnerItemId({ lang: 'tr', lemma: 'çocuk', glossLang: 'en' }),
    lang: 'tr',
    lemma: 'çocuk',
    glossLang: 'en',
    gloss: 'child',
    glossSource: 'list',
    conceptId: 'child',
    source: 'looked-up',
    entryId: null,
    context: null,
    contextGloss: null,
    contextForm: null,
    addedAt: FIXED_NOW - 5 * DAY_MS,
    lookups: 2,
    lastLookupAt: FIXED_NOW - 2 * DAY_MS,
  };
  const dueWordEvent: AnswerEvent = {
    kind: 'answer',
    id: 'ev-due-word',
    itemKey: conceptKey({ conceptId: 'child', lang: 'tr', direction: 'p' }),
    at: FIXED_NOW - 4 * DAY_MS,
    day: TODAY - 4,
    deviceId: 'dev-phone',
    exercise: 'recall',
    exerciseId: null,
    verdict: 'miss',
    rating: 'again',
    hintUsed: false,
    retry: false,
  };
  const dueSkillMissEvent: AnswerEvent = {
    kind: 'answer',
    id: 'ev-due-skill',
    itemKey: skillKey('tr', 'tr.a1.01'),
    at: FIXED_NOW - 2 * DAY_MS,
    day: TODAY - 2,
    deviceId: 'dev-phone',
    exercise: 'gap',
    exerciseId: 'tr.a1.01.g1',
    verdict: 'miss',
    rating: 'again',
    hintUsed: false,
    retry: false,
    errorTag: 'tr.case.loc-for-dat',
  };

  const wireRows: WireRow[] = options?.initialRows ?? [
    makeWireRow('profile', person.id, asJsonObj(person)),
    makeWireRow('profile', trProfile.id, asJsonObj(trProfile)),
    makeWireRow('items', childRow.id, asJsonObj(childRow)),
    eventToWire(dueWordEvent),
    eventToWire(dueSkillMissEvent),
  ];

  const appendedEvents: ReviewEvent[] = [];
  const upsertedRows: { collection: RowCollection; row: Rows[RowCollection] }[] = [];
  const auditLogs: AuditEntry[] = [];

  const sharedCourse = makeValidOwnCourse('shared0000000001', 1);
  const sharedCourses: PublicCourse[] = options?.sharedCourses ?? [
    {
      course: sharedCourse,
      sharedBy: 'community-author',
      readBy: null,
      rough: false,
      day: '2026-12-28',
      licence: 'cc0-1.0',
    },
  ];
  const sharedCards: CourseCard[] = sharedCourses.map((entry) => ({
    id: entry.course.id,
    version: entry.course.version,
    title: entry.course.title,
    goal: entry.course.goal,
    lang: entry.course.lang,
    level: entry.course.level,
    explainIn: entry.course.explainIn,
    parts: entry.course.parts.length,
    exercises: entry.course.parts.reduce((sum, part) => sum + part.items.length, 0),
    sharedBy: entry.sharedBy,
    readBy: entry.readBy,
    rough: entry.rough,
    writer: { via: entry.course.madeBy.advanced.via, model: entry.course.madeBy.advanced.model },
    contentHash: 'deadbeef',
    day: entry.day,
  }));

  const fullToken: ResolvedBearerToken = {
    tokenId: 'tok-full',
    userId: 42,
    kind: 'pat',
    clientId: null,
    label: 'Voice Agent',
    prefix: 'kn_pat_12345678',
    deviceId: 'mcp:kn_pat_12345678',
    scopes: [...MCP_SCOPES],
    resource: 'https://kenning.altan.fyi/mcp',
  };
  const readOnlyToken: ResolvedBearerToken = {
    tokenId: 'tok-readonly',
    userId: 42,
    kind: 'pat',
    clientId: null,
    label: 'Read Only',
    prefix: 'kn_pat_readonly',
    deviceId: 'mcp:kn_pat_readonly',
    scopes: ['curriculum:read'] satisfies McpScope[],
    resource: 'https://kenning.altan.fyi/mcp',
  };
  const tokenMap = options?.tokens ?? {
    'valid-full-token': fullToken,
    'valid-readonly-token': readOnlyToken,
  };

  const deps: McpRouterDeps = {
    getDb: () => null,
    packs,
    appUrl: () => TEST_APP_URL,
    isEnabled: () => enabled,
    now: () => FIXED_NOW,
    buildTime: FIXED_BUILD_TIME,
    resolveToken: async ({ rawToken }) => tokenMap[rawToken] ?? null,
    loadSnapshot: async (_userId, nowMs) => buildSnapshotFromWireRows({ rows: wireRows, now: nowMs }),
    appendReviews: async ({ events }) => {
      const before = seq;
      for (const event of events) {
        appendedEvents.push(event);
        wireRows.push(eventToWire(event));
        seq += 1;
      }
      const cards = new Map<string, Card | null>();
      const snapshot = buildSnapshotFromWireRows({ rows: wireRows, now: FIXED_NOW });
      for (const event of events) {
        const allForKey = snapshot.reviews.filter((entry) => entry.itemKey === event.itemKey);
        cards.set(event.itemKey, foldCard(event.itemKey, allForKey));
      }
      return {
        outcome: { state: 'applied', epoch: 'test-epoch', before, after: seq },
        rejected: [],
        cards,
      };
    },
    upsertRow: async ({ collection, row, deviceId, now: at }) => {
      upsertedRows.push({ collection, row });
      const existingIndex = wireRows.findIndex((entry) => entry.c === collection && entry.id === row.id);
      const existingWire = existingIndex >= 0 ? wireRows[existingIndex] : undefined;
      const existing =
        existingWire === undefined
          ? null
          : {
              lamport: existingWire.l,
              deviceId: existingWire.d,
              deleted: existingWire.del,
              payload: existingWire.del ? null : existingWire.p,
              seen: existingWire.s ?? null,
            };
      const { wire, lamport } = prepareMutableWireRow({
        collection,
        row,
        deviceId,
        now: at ?? FIXED_NOW,
        existing,
      });
      if (existingIndex >= 0) {
        wireRows[existingIndex] = wire;
      } else {
        wireRows.push(wire);
      }
      const before = seq;
      seq += 1;
      return {
        outcome: { state: 'applied', epoch: 'test-epoch', before, after: seq },
        rejected: [],
        lamport,
      };
    },
    listPublicCourses: async ({ lang }) =>
      lang === undefined ? sharedCards : sharedCards.filter((card) => card.lang === lang),
    getPublicCourse: async (courseId) => sharedCourses.find((entry) => entry.course.id === courseId) ?? null,
    audit: async (entry) => {
      auditLogs.push(entry);
    },
  };

  const app = express();
  app.use(createMcpRouter(deps));
  app.get('/healthcheck', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  return {
    app,
    wireRows,
    appendedEvents,
    upsertedRows,
    auditLogs,
    setEnabled: (value) => {
      enabled = value;
    },
  };
}

async function postMcp(
  origin: string,
  path: '/mcp' | '/mcp/public',
  body: JsonObject,
  token?: string,
): Promise<{ status: number; headers: Headers; json: z.output<typeof rpcResponseSchema> }> {
  const headers = new Headers({
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  });
  if (token !== undefined) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${origin}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    json: rpcResponseSchema.parse(JSON.parse(text)),
  };
}

async function callTool(
  origin: string,
  path: '/mcp' | '/mcp/public',
  name: string,
  args: JsonObject,
  token?: string,
): Promise<z.output<typeof toolCallResultSchema>> {
  const res = await postMcp(
    origin,
    path,
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
    token,
  );
  assert.equal(res.status, 200, `tool ${name} returned HTTP ${res.status}: ${JSON.stringify(res.json)}`);
  assert.equal(res.json.error, undefined, `tool ${name} returned JSON-RPC error: ${JSON.stringify(res.json.error)}`);
  return toolCallResultSchema.parse(res.json.result);
}

describe('MCP router gating, CORS, methods, and auth challenges', () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it('returns 404 on /mcp and /mcp/public when MCP_ENABLED is false without touching other routes', async () => {
    const harness = buildTestHarness();
    harness.setEnabled(false);

    await listening(harness.app, async (origin) => {
      const authed = await fetch(`${origin}/mcp`, { method: 'POST' });
      assert.equal(authed.status, 404);
      const pub = await fetch(`${origin}/mcp/public`, { method: 'POST' });
      assert.equal(pub.status, 404);
      const health = await fetch(`${origin}/healthcheck`);
      assert.equal(health.status, 200);
    });
  });

  it('serves CORS preflight 204 and rejects GET/DELETE with 405 Allow: POST, OPTIONS', async () => {
    const harness = buildTestHarness();

    await listening(harness.app, async (origin) => {
      for (const path of ['/mcp', '/mcp/public'] as const) {
        const opt = await fetch(`${origin}${path}`, { method: 'OPTIONS' });
        assert.equal(opt.status, 204);
        assert.equal(opt.headers.get('access-control-allow-origin'), '*');
        assert.match(opt.headers.get('access-control-allow-headers') ?? '', /Authorization/);
        assert.equal(opt.headers.get('access-control-expose-headers'), 'Mcp-Session-Id');

        const getRes = await fetch(`${origin}${path}`, { method: 'GET' });
        assert.equal(getRes.status, 405);
        assert.equal(getRes.headers.get('allow'), 'POST, OPTIONS');

        const delRes = await fetch(`${origin}${path}`, { method: 'DELETE' });
        assert.equal(delRes.status, 405);
        assert.equal(delRes.headers.get('allow'), 'POST, OPTIONS');
      }
    });
  });

  it('returns 401 with RFC 9728 WWW-Authenticate when Bearer token is missing or invalid', async () => {
    const harness = buildTestHarness();

    await listening(harness.app, async (origin) => {
      const missing = await postMcp(origin, '/mcp', {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
      });
      assert.equal(missing.status, 401);
      assert.match(
        missing.headers.get('www-authenticate') ?? '',
        /resource_metadata="https:\/\/kenning\.altan\.fyi\/\.well-known\/oauth-protected-resource"/,
      );

      const bad = await postMcp(
        origin,
        '/mcp',
        {
          jsonrpc: '2.0',
          id: 2,
          method: 'initialize',
          params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
        },
        'bogus-token',
      );
      assert.equal(bad.status, 401);
      assert.match(bad.headers.get('www-authenticate') ?? '', /error="invalid_token"/);
    });
  });

  it('rate limits public MCP requests past 60 per minute with 429 and Retry-After', async () => {
    const harness = buildTestHarness();

    await listening(harness.app, async (origin) => {
      const listReq = { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} } satisfies JsonObject;
      for (let i = 0; i < 60; i += 1) {
        const res = await postMcp(origin, '/mcp/public', listReq);
        assert.equal(res.status, 200);
      }
      const blocked = await postMcp(origin, '/mcp/public', listReq);
      assert.equal(blocked.status, 429);
      assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
    });
  });
});

describe('/mcp/public anonymous read-only server', () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it('exposes only the 3 public tools and 2 public resources and answers curriculum, course, and dictionary calls', async () => {
    const harness = buildTestHarness();

    await listening(harness.app, async (origin) => {
      const init = await postMcp(origin, '/mcp/public', {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
      });
      assert.equal(init.status, 200);

      const listRes = await postMcp(origin, '/mcp/public', {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {},
      });
      const toolsResult = z.object({ tools: z.array(z.object({ name: z.string() })) }).parse(listRes.json.result);
      assert.deepEqual(
        toolsResult.tools.map((t) => t.name).toSorted(),
        ['course_get', 'curriculum_list', 'dictionary_lookup'],
      );

      const curriculum = await callTool(origin, '/mcp/public', 'curriculum_list', { lang: 'tr' });
      assert.equal(curriculum.isError, undefined);
      const currData = z
        .object({
          availableLanguages: z.array(z.string()),
          units: z.array(z.object({ id: z.string() })),
          topics: z.array(z.object({ id: z.string(), conceptCount: z.number() })),
          scenes: z.array(z.object({ id: z.string(), hasTalk: z.boolean() })),
          sharedCourses: z.array(z.object({ id: z.string() })),
          ownCourses: z.array(z.object({ id: z.string() })),
        })
        .parse(curriculum.structuredContent);
      assert.deepEqual(currData.availableLanguages, ['tr']);
      assert.equal(currData.units[0]?.id, 'tr.a1.01');
      assert.equal(currData.topics.length, 12);
      assert.equal(currData.scenes[0]?.hasTalk, true);
      assert.equal(currData.sharedCourses[0]?.id, 'shared0000000001');
      assert.equal(currData.ownCourses.length, 0);

      const unitRes = await callTool(origin, '/mcp/public', 'course_get', {
        kind: 'unit',
        lang: 'tr',
        id: 'tr.a1.01',
        voiceMode: true,
      });
      const unitData = z
        .object({
          rule: z.object({ short: z.string(), table: z.null() }),
          teacherNote: z.string(),
          exercises: z.array(z.object({ id: z.string() })),
        })
        .parse(unitRes.structuredContent);
      assert.match(unitData.rule.short, /softens to ğ/);
      assert.equal(unitData.rule.table, null);
      assert.match(unitData.teacherNote, /durak/);
      assert.equal(unitData.exercises.length, 2);

      const sharedRes = await callTool(origin, '/mcp/public', 'course_get', {
        kind: 'shared',
        id: 'shared0000000001',
        includeExercises: true,
      });
      const sharedData = z
        .object({
          kind: z.literal('shared'),
          id: z.literal('shared0000000001'),
          parts: z.array(z.object({ id: z.string() })),
          sharedMeta: z.object({ sharedBy: z.string().nullable(), licence: z.string() }),
        })
        .parse(sharedRes.structuredContent);
      assert.equal(sharedData.parts.length, 1);
      assert.equal(sharedData.sharedMeta.sharedBy, 'community-author');

      const ownDenied = await callTool(origin, '/mcp/public', 'course_get', {
        kind: 'own',
        id: 'abcdefghijklmnop',
      });
      assert.equal(ownDenied.isError, true);
      assert.match(ownDenied.content[0]?.text ?? '', /progress:read/);

      const lookup = await callTool(origin, '/mcp/public', 'dictionary_lookup', {
        query: 'durağa',
        lang: 'tr',
        glossLang: 'en',
      });
      const lookupData = z
        .object({
          found: z.boolean(),
          entries: z.array(
            z.object({
              lemma: z.string(),
              senses: z.array(
                z.object({
                  conceptId: z.string(),
                  teacherNote: z.object({ en: z.string().nullable() }).nullable(),
                }),
              ),
            }),
          ),
          forms: z.array(z.object({ slot: z.string(), unitId: z.string().nullable() })),
          triggeredUnits: z.array(z.object({ unitId: z.string() })),
        })
        .parse(lookup.structuredContent);
      assert.equal(lookupData.found, true);
      assert.equal(lookupData.entries[0]?.lemma, 'durak');
      assert.equal(lookupData.forms[0]?.slot, 'dat.sg');
      assert.equal(lookupData.forms[0]?.unitId, 'tr.a1.01');
      assert.equal(lookupData.triggeredUnits[0]?.unitId, 'tr.a1.01');
      assert.match(lookupData.entries[0]?.senses[0]?.teacherNote?.en ?? '', /softens final k/);

      const readRes = await postMcp(origin, '/mcp/public', {
        jsonrpc: '2.0',
        id: 3,
        method: 'resources/read',
        params: { uri: 'kenning://unit/tr/tr.a1.01' },
      });
      assert.equal(readRes.status, 200);
      const resourceData = z
        .object({ contents: z.array(z.object({ uri: z.string(), text: z.string() })) })
        .parse(readRes.json.result);
      assert.equal(resourceData.contents[0]?.uri, 'kenning://unit/tr/tr.a1.01');
      assert.match(resourceData.contents[0]?.text ?? '', /tr\.a1\.01/);
    });
  });
});

describe('/mcp authenticated server: all 12 tools, 4 resources, 4 prompts, and scopes', () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it('lists all 12 tools, 4 prompts, reads all 4 resources, and returns em-dash-free prompt text', async () => {
    const harness = buildTestHarness();

    await listening(harness.app, async (origin) => {
      const listTools = await postMcp(
        origin,
        '/mcp',
        { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
        'valid-full-token',
      );
      const toolsData = z
        .object({
          tools: z.array(
            z.object({
              name: z.string(),
              annotations: z.object({ openWorldHint: z.boolean().optional() }).optional(),
            }),
          ),
        })
        .parse(listTools.json.result);
      assert.deepEqual(
        toolsData.tools.map((t) => t.name).toSorted(),
        [
          'course_get',
          'course_save',
          'course_validate',
          'curriculum_list',
          'dictionary_lookup',
          'learner_overview',
          'lesson_start',
          'lesson_submit',
          'note_save',
          'scene_finish',
          'scene_start',
          'stack_add',
        ],
      );
      for (const tool of toolsData.tools) {
        assert.equal(tool.annotations?.openWorldHint, false);
      }

      for (const uri of [
        'kenning://profile',
        'kenning://courses/tr',
        'kenning://unit/tr/tr.a1.01',
        'kenning://stack/tr/due',
      ]) {
        const res = await postMcp(
          origin,
          '/mcp',
          { jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri } },
          'valid-full-token',
        );
        assert.equal(res.status, 200, `resource ${uri} failed`);
        assert.equal(res.json.error, undefined);
      }

      const listPrompts = await postMcp(
        origin,
        '/mcp',
        { jsonrpc: '2.0', id: 3, method: 'prompts/list', params: {} },
        'valid-full-token',
      );
      const promptsData = z.object({ prompts: z.array(z.object({ name: z.string() })) }).parse(listPrompts.json.result);
      assert.deepEqual(
        promptsData.prompts.map((p) => p.name).toSorted(),
        ['build_mini_course', 'vocab_sprint', 'voice_lesson', 'voice_roleplay'],
      );

      for (const name of ['voice_lesson', 'voice_roleplay', 'vocab_sprint', 'build_mini_course']) {
        const got = await postMcp(
          origin,
          '/mcp',
          { jsonrpc: '2.0', id: 4, method: 'prompts/get', params: { name, arguments: { lang: 'tr' } } },
          'valid-full-token',
        );
        assert.equal(got.status, 200);
        const promptText = JSON.stringify(got.json.result);
        assert.equal(promptText.includes('\u2014'), false, `prompt ${name} must not contain em dash`);
      }
    });
  });

  it('runs learner_overview, stack_add, and note_save cleanly through Sync v2', async () => {
    const harness = buildTestHarness();

    await listening(harness.app, async (origin) => {
      const overview = await callTool(origin, '/mcp', 'learner_overview', { lang: 'tr' }, 'valid-full-token');
      const overviewData = z
        .object({
          activeLang: z.literal('tr'),
          dueWordCount: z.number(),
          dueSkillCount: z.number(),
          upcoming7Days: z.array(z.object({ dayOffset: z.number() })),
          weakErrorTags: z.array(z.object({ tag: z.string(), count: z.number(), say: z.string().nullable() })),
          courseProgress: z.object({ totalUnits: z.number(), startedUnits: z.number() }),
        })
        .parse(overview.structuredContent);
      assert.equal(overviewData.dueWordCount, 1);
      assert.equal(overviewData.dueSkillCount, 1);
      assert.equal(overviewData.upcoming7Days.length, 7);
      assert.equal(overviewData.weakErrorTags[0]?.tag, 'tr.case.loc-for-dat');
      assert.match(overviewData.weakErrorTags[0]?.say ?? '', /-da\/-ta/);
      assert.equal(overviewData.courseProgress.totalUnits, 1);
      assert.equal(overviewData.courseProgress.startedUnits, 1);

      const added = await callTool(
        origin,
        '/mcp',
        'stack_add',
        {
          lang: 'tr',
          words: [
            { lemma: 'çay', gloss: 'tea', context: 'İki çay lütfen.', contextForm: 'çay' },
            { lemma: 'simit', gloss: 'sesame ring' },
          ],
        },
        'valid-full-token',
      );
      const addedData = z
        .object({
          added: z.array(
            z.object({ lemma: z.string(), conceptId: z.string().nullable(), glossSource: z.enum(['list', 'own']) }),
          ),
          syncedSeq: z.number(),
        })
        .parse(added.structuredContent);
      assert.equal(addedData.added[0]?.conceptId, 'tea');
      assert.equal(addedData.added[0]?.glossSource, 'list');
      assert.equal(addedData.added[1]?.conceptId, null);
      assert.equal(addedData.added[1]?.glossSource, 'own');
      assert.ok(addedData.syncedSeq > 10);

      const note = await callTool(
        origin,
        '/mcp',
        'note_save',
        { title: 'Dative note', body: 'Use -a/-e for direction in Turkish.', lang: 'tr' },
        'valid-full-token',
      );
      assert.equal(note.isError, undefined);
      const savedDoc = harness.upsertedRows.find((entry) => entry.collection === 'documents');
      assert.ok(savedDoc !== undefined);
      const docRow = rowSchemas.documents.parse(savedDoc.row);
      assert.equal(docRow.kind, 'tutor-note');
      const parsedTutorNote = readTutorNote(docRow);
      assert.ok(parsedTutorNote !== null);
      assert.equal(parsedTutorNote.blocks[0]?.text, 'Use -a/-e for direction in Turkish.');
    });
  });

  it('runs lesson_start and lesson_submit with nudge, voiceMode accent slip vs real grammar miss', async () => {
    const harness = buildTestHarness();

    await listening(harness.app, async (origin) => {
      const packet = await callTool(
        origin,
        '/mcp',
        'lesson_start',
        { mode: 'today', lang: 'tr', voiceMode: true, limit: 8 },
        'valid-full-token',
      );
      const packetData = z
        .object({
          mode: z.literal('today'),
          voiceMode: z.literal(true),
          voiceGuidance: z.string(),
          steps: z.array(
            z.object({
              stepKind: z.string(),
              itemKey: z.string(),
              exerciseId: z.string().nullable(),
              spokenHint: z.string().nullable(),
            }),
          ),
        })
        .parse(packet.structuredContent);
      assert.ok(packetData.steps.length >= 2);
      assert.ok(packetData.steps.every((step) => step.spokenHint !== null));

      // Empty answer returns nudge and writes ZERO review events.
      const beforeEvents = harness.appendedEvents.length;
      const nudge = await callTool(
        origin,
        '/mcp',
        'lesson_submit',
        { lang: 'tr', itemKey: skillKey('tr', 'tr.a1.01'), exerciseId: 'tr.a1.01.g1', answer: '   ', voiceMode: true },
        'valid-full-token',
      );
      const nudgeData = z
        .object({ kind: z.literal('nudge'), nudgeReason: z.literal('empty'), srs: z.null() })
        .parse(nudge.structuredContent);
      assert.equal(nudgeData.kind, 'nudge');
      assert.equal(harness.appendedEvents.length, beforeEvents);

      // Voice mode diacritic slip ("duraga" for "durağa") -> spokenCorrect: true, rating upgraded to 'good'.
      const voiceSlip = await callTool(
        origin,
        '/mcp',
        'lesson_submit',
        {
          lang: 'tr',
          itemKey: skillKey('tr', 'tr.a1.01'),
          exerciseId: 'tr.a1.01.g1',
          answer: 'duraga',
          voiceMode: true,
        },
        'valid-full-token',
      );
      const voiceSlipData = z
        .object({
          kind: z.literal('verdict'),
          verdict: z.literal('correct'),
          spokenCorrect: z.literal(true),
          slip: z.literal('letter'),
          expected: z.literal('durağa'),
          srs: z.object({ rating: z.literal('good'), syncedSeq: z.number() }),
        })
        .parse(voiceSlip.structuredContent);
      assert.equal(voiceSlipData.srs.rating, 'good');
      // Verify raw learner answer is never stored on the review event.
      assert.equal(JSON.stringify(harness.appendedEvents.at(-1)).includes('duraga'), false);

      // Same letter slip in text mode (voiceMode: false) keeps rating 'hard'.
      const textSlip = await callTool(
        origin,
        '/mcp',
        'lesson_submit',
        {
          lang: 'tr',
          itemKey: skillKey('tr', 'tr.a1.01'),
          exerciseId: 'tr.a1.01.g1',
          answer: 'duraga',
          voiceMode: false,
        },
        'valid-full-token',
      );
      const textSlipData = z
        .object({ verdict: z.literal('correct'), slip: z.literal('letter'), srs: z.object({ rating: z.literal('hard') }) })
        .parse(textSlip.structuredContent);
      assert.equal(textSlipData.srs.rating, 'hard');

      // Voice mode letter slip with hintUsed: true stays 'hard' (not upgraded to 'good').
      const voiceSlipWithHint = await callTool(
        origin,
        '/mcp',
        'lesson_submit',
        {
          lang: 'tr',
          itemKey: skillKey('tr', 'tr.a1.01'),
          exerciseId: 'tr.a1.01.g1',
          answer: 'duraga',
          voiceMode: true,
          hintUsed: true,
        },
        'valid-full-token',
      );
      const voiceSlipHintData = z
        .object({ spokenCorrect: z.literal(true), srs: z.object({ rating: z.literal('hard') }) })
        .parse(voiceSlipWithHint.structuredContent);
      assert.equal(voiceSlipHintData.srs.rating, 'hard');

      // Verify unit, vocab, and topic lesson_start modes as well.
      const unitPacket = await callTool(
        origin,
        '/mcp',
        'lesson_start',
        { mode: 'unit', lang: 'tr', unitId: 'tr.a1.01', voiceMode: false },
        'valid-full-token',
      );
      const unitPacketData = z
        .object({
          unitContext: z.object({ rule: z.object({ table: z.object({ head: z.array(z.string()) }) }) }),
          steps: z.array(z.object({ exerciseId: z.string() })),
        })
        .parse(unitPacket.structuredContent);
      assert.equal(unitPacketData.steps.length, 2);
      assert.equal(unitPacketData.unitContext.rule.table.head.length, 2);

      const topicPacket = await callTool(
        origin,
        '/mcp',
        'lesson_start',
        { mode: 'topic', lang: 'tr', topic: 'food', voiceMode: true },
        'valid-full-token',
      );
      const topicPacketData = z
        .object({
          mode: z.literal('topic'),
          steps: z.array(z.object({ itemKey: z.string(), lemma: z.null(), prompt: z.string() })),
        })
        .parse(topicPacket.structuredContent);
      assert.equal(topicPacketData.steps[0]?.itemKey, conceptKey({ conceptId: 'tea', lang: 'tr', direction: 'p' }));
      assert.equal(topicPacketData.steps[0]?.lemma, null);

      const vocabPacket = await callTool(
        origin,
        '/mcp',
        'lesson_start',
        { mode: 'vocab', lang: 'tr', limit: 5 },
        'valid-full-token',
      );
      const vocabPacketData = z
        .object({ mode: z.literal('vocab'), steps: z.array(z.object({ itemKey: z.string() })) })
        .parse(vocabPacket.structuredContent);
      assert.ok(vocabPacketData.steps.length >= 1);

      // Real grammar/suffix miss ("durakta") stays spokenCorrect: false even in voiceMode: true!
      const miss = await callTool(
        origin,
        '/mcp',
        'lesson_submit',
        {
          lang: 'tr',
          itemKey: skillKey('tr', 'tr.a1.01'),
          exerciseId: 'tr.a1.01.g1',
          answer: 'durakta',
          voiceMode: true,
        },
        'valid-full-token',
      );
      const missData = z
        .object({
          kind: z.literal('verdict'),
          verdict: z.literal('miss'),
          spokenCorrect: z.literal(false),
          errorTag: z.literal('tr.case.loc-for-dat'),
          verifiedExplanation: z.object({ tagSay: z.string(), why: z.string(), ruleShort: z.string() }),
          srs: z.object({ rating: z.literal('again') }),
        })
        .parse(miss.structuredContent);
      assert.match(missData.verifiedExplanation.tagSay, /-da\/-ta/);
      assert.match(missData.verifiedExplanation.why, /durağa/);

      // Word recall in voiceMode: "cocuk" for "çocuk" passes with spokenCorrect: true and rating 'good'.
      const wordRecall = await callTool(
        origin,
        '/mcp',
        'lesson_submit',
        {
          lang: 'tr',
          itemKey: conceptKey({ conceptId: 'child', lang: 'tr', direction: 'p' }),
          answer: 'cocuk',
          voiceMode: true,
        },
        'valid-full-token',
      );
      const wordRecallData = z
        .object({
          verdict: z.literal('correct'),
          spokenCorrect: z.literal(true),
          slip: z.literal('letter'),
          srs: z.object({ rating: z.literal('good') }),
        })
        .parse(wordRecall.structuredContent);
      assert.equal(wordRecallData.srs.rating, 'good');
    });
  });

  it('runs scene_start and scene_finish with deterministic goal checking and zero utterance persistence', async () => {
    const harness = buildTestHarness();

    await listening(harness.app, async (origin) => {
      const started = await callTool(origin, '/mcp', 'scene_start', { lang: 'tr' }, 'valid-full-token');
      const sceneData = z
        .object({
          id: z.literal('tr.scene.cafe'),
          talk: z.object({ opening: z.string(), facts: z.array(z.string()), unknown: z.string() }),
          goals: z.array(z.object({ id: z.string() })),
          focusWords: z.array(z.object({ lemma: z.string(), due: z.boolean() })),
        })
        .parse(started.structuredContent);
      assert.equal(sceneData.goals.length, 2);
      assert.equal(sceneData.focusWords[0]?.lemma, 'çocuk');

      const secretUtterance = 'Merhaba, iki cay lutfen, hava cok guzel.';
      const finished = await callTool(
        origin,
        '/mcp',
        'scene_finish',
        {
          lang: 'tr',
          sceneId: 'tr.scene.cafe',
          learnerLines: [secretUtterance],
          candidateWords: [
            { lemma: 'çocuk', gloss: 'child' },
            { lemma: 'hesap', gloss: 'bill' },
          ],
          saveSummaryNote: true,
          summaryText: 'Practised ordering tea politely.',
        },
        'valid-full-token',
      );
      const finishData = z
        .object({
          goalsCompleted: z.array(z.object({ id: z.string() })),
          goalsRemaining: z.array(z.object({ id: z.string() })),
          suggestedStackAdds: z.array(z.object({ lemma: z.string(), alreadyInStack: z.boolean() })),
          savedNoteId: z.string(),
        })
        .parse(finished.structuredContent);
      assert.deepEqual(
        finishData.goalsCompleted.map((g) => g.id),
        ['order-tea'],
      );
      assert.deepEqual(
        finishData.goalsRemaining.map((g) => g.id),
        ['ask-bill'],
      );
      assert.equal(finishData.suggestedStackAdds[0]?.alreadyInStack, true);
      assert.equal(finishData.suggestedStackAdds[1]?.alreadyInStack, false);

      // Verify raw learnerLines are NEVER persisted anywhere in synced rows.
      assert.equal(JSON.stringify(harness.wireRows).includes(secretUtterance), false);
    });
  });

  it('validates and saves OwnCourse with course_validate and course_save, rejecting invalid courses', async () => {
    const harness = buildTestHarness();

    await listening(harness.app, async (origin) => {
      const brokenCourse = makeValidOwnCourse('broken0000000001', 1);
      // Make a wrong answer collide with the right answer so faultSteps flags it.
      brokenCourse.parts[0]!.items[0]!.wrong[0] = { answer: 'çay', mistake: 'wrong-drink' };

      const brokenPayload = asJsonObj(brokenCourse);
      const badValidation = await callTool(
        origin,
        '/mcp',
        'course_validate',
        { course: brokenPayload },
        'valid-full-token',
      );
      const badData = z
        .object({ valid: z.literal(false), faults: z.array(z.object({ itemId: z.string(), message: z.string() })) })
        .parse(badValidation.structuredContent);
      assert.ok(badData.faults.length >= 1);

      const refusedSave = await callTool(
        origin,
        '/mcp',
        'course_save',
        { course: brokenPayload },
        'valid-full-token',
      );
      assert.equal(refusedSave.isError, true);

      const goodCourse = makeValidOwnCourse('goodcourse000001', 1);
      const goodPayload = asJsonObj(goodCourse);
      const goodValidation = await callTool(
        origin,
        '/mcp',
        'course_validate',
        { course: goodPayload },
        'valid-full-token',
      );
      const goodValData = z
        .object({
          valid: z.literal(true),
          summary: z.object({ parts: z.literal(1), totalExercises: z.literal(8), words: z.literal(2) }),
        })
        .parse(goodValidation.structuredContent);
      assert.equal(goodValData.valid, true);

      const saved = await callTool(
        origin,
        '/mcp',
        'course_save',
        { course: goodPayload, addWordsToStack: true },
        'valid-full-token',
      );
      const savedData = z
        .object({
          courseId: z.literal('goodcourse000001'),
          version: z.literal(1),
          appPath: z.literal('/practice/own/goodcourse000001'),
          stackWordsAdded: z.literal(2),
          syncedSeq: z.number(),
        })
        .parse(saved.structuredContent);
      assert.equal(savedData.appPath, '/practice/own/goodcourse000001');

      const docRow = harness.upsertedRows.find(
        (entry) => entry.collection === 'documents' && entry.row.id === courseRowId('goodcourse000001'),
      );
      assert.ok(docRow !== undefined);
      assert.deepEqual(rowSchemas.documents.parse(docRow.row).origin, { from: 'made' });

      // Can immediately start an own-course lesson from the newly saved course!
      const ownLesson = await callTool(
        origin,
        '/mcp',
        'lesson_start',
        { mode: 'own-course', courseId: 'goodcourse000001', limit: 4 },
        'valid-full-token',
      );
      const ownLessonData = z
        .object({ mode: z.literal('own-course'), steps: z.array(z.object({ exerciseId: z.string() })) })
        .parse(ownLesson.structuredContent);
      assert.equal(ownLessonData.steps.length, 4);
    });
  });

  it('enforces scope guards and records denied and ok audit outcomes', async () => {
    const harness = buildTestHarness();

    await listening(harness.app, async (origin) => {
      const okRead = await callTool(
        origin,
        '/mcp',
        'curriculum_list',
        { lang: 'tr' },
        'valid-readonly-token',
      );
      assert.equal(okRead.isError, undefined);

      const deniedOverview = await callTool(
        origin,
        '/mcp',
        'learner_overview',
        { lang: 'tr' },
        'valid-readonly-token',
      );
      assert.equal(deniedOverview.isError, true);
      assert.match(deniedOverview.content[0]?.text ?? '', /Missing required scope: progress:read/);

      const deniedWrite = await callTool(
        origin,
        '/mcp',
        'lesson_submit',
        { lang: 'tr', itemKey: skillKey('tr', 'tr.a1.01'), exerciseId: 'tr.a1.01.g1', answer: 'durağa' },
        'valid-readonly-token',
      );
      assert.equal(deniedWrite.isError, true);
      assert.match(deniedWrite.content[0]?.text ?? '', /Missing required scope: practice:write/);

      const deniedOwnCourseGet = await callTool(
        origin,
        '/mcp',
        'course_get',
        { kind: 'own', id: 'goodcourse000001' },
        'valid-readonly-token',
      );
      assert.equal(deniedOwnCourseGet.isError, true);
      assert.match(deniedOwnCourseGet.content[0]?.text ?? '', /Missing required scope: progress:read/);

      assert.deepEqual(
        harness.auditLogs.map((entry) => ({ tool: entry.toolName, outcome: entry.outcome })),
        [
          { tool: 'curriculum_list', outcome: 'ok' },
          { tool: 'learner_overview', outcome: 'denied' },
          { tool: 'lesson_submit', outcome: 'denied' },
          { tool: 'course_get', outcome: 'denied' },
        ],
      );
    });
  });
});
