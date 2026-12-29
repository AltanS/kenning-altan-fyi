/** Capable-model role fallback and structured Translate desk moves (checkTranslation and exploreEntry). */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { FORBIDDEN_KEYWORDS, type Connection, type Roles } from '#app/lib/ai/model/port';
import { isJsonObject } from '#app/lib/ai/model/schema';
import { createCheckTranslation, createExploreEntry } from '#app/lib/ai/tutor/capable-moves';
import type { TutorContent } from '#app/lib/ai/tutor/content';
import type { TutorModel } from '#app/lib/ai/tutor/contracts';
import { readCapableModel, readTutorModel } from '#app/lib/ai/tutor/model';
import {
  buildCheckTranslationPrompt,
  CHECK_TRANSLATION_JSON,
  checkTranslationJsonSchema,
  parseCheckTranslation,
} from '#app/lib/ai/tutor/moves/check-translation';
import {
  buildExploreEntryPrompt,
  EXPLORE_ENTRY_JSON,
  exploreEntryJsonSchema,
  parseExploreEntry,
} from '#app/lib/ai/tutor/moves/explore-entry';
import { createTutor } from '#app/lib/ai/tutor/tutor';
import type { JsonObject } from '#app/lib/json';
import type { ExplainLang } from '#app/lib/lang';
import { createMemoryStore } from '#app/lib/store/memory';
import { createFakeModelPort, FAKE_MODELS, type FakeScript } from '../../support/fake-model-port';
import { NOW, storeWith } from '../practice/helpers';

const CAPABLE_MODEL: TutorModel = {
  ref: FAKE_MODELS.capable.ref,
  provider: FAKE_MODELS.capable.connection.provider,
  place: FAKE_MODELS.capable.connection.place,
  name: FAKE_MODELS.capable.connection.label,
  maker: null,
  label: 'Claude Sonnet 5.6',
  cls: 'capable',
  family: 'claude',
};

const MIDDLE_MODEL: TutorModel = {
  ref: FAKE_MODELS.middle.ref,
  provider: FAKE_MODELS.middle.connection.provider,
  place: FAKE_MODELS.middle.connection.place,
  name: FAKE_MODELS.middle.connection.label,
  maker: 'Google',
  label: 'Gemini 3.8 Flash',
  cls: 'middle',
  family: 'gemini-flash',
};

const EMPTY_CONTENT: TutorContent = {
  units: async () => ({ units: [], tags: [] }),
  scenes: async () => [],
  lexicon: async () => null,
};

const UNTESTED_INFO = ({ family, lang }: { family: string; lang: 'en' | 'de' | 'tr' | 'es' }) => ({
  standing: 'untested' as const,
  family,
  lang,
  samples: null,
  wrong: null,
  misfit: null,
  readBy: null,
});

const FORBIDDEN = new Set<string>(FORBIDDEN_KEYWORDS);

function findForbiddenKeyword(node: JsonObject): string | null {
  for (const [key, value] of Object.entries(node)) {
    if (FORBIDDEN.has(key)) return key;
    if (isJsonObject(value)) {
      const nested = findForbiddenKeyword(value);
      if (nested !== null) return nested;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (isJsonObject(item)) {
          const nested = findForbiddenKeyword(item);
          if (nested !== null) return nested;
        }
      }
    }
  }
  return null;
}

const ALL_CONNECTIONS: Connection[] = [
  FAKE_MODELS.capable.connection,
  FAKE_MODELS.middle.connection,
  FAKE_MODELS.small.connection,
];

async function resolveWith(roles: Roles | null, savedConnections: Connection[] = ALL_CONNECTIONS) {
  const store = createMemoryStore();
  await store.kv.set('aiConnections', savedConnections);
  if (roles !== null) await store.kv.set('aiRoles', roles);
  const port = createFakeModelPort([]);
  return {
    capable: await readCapableModel({ kv: store.kv, port }),
    tutor: await readTutorModel({ kv: store.kv, port }),
  };
}

describe('readCapableModel', () => {

  it('prefers advanced over tutor and fast', async () => {
    const { capable, tutor } = await resolveWith({
      advanced: FAKE_MODELS.capable.ref,
      tutor: FAKE_MODELS.middle.ref,
      fast: FAKE_MODELS.small.ref,
    });
    assert.deepEqual(capable?.ref, FAKE_MODELS.capable.ref);
    assert.deepEqual(tutor?.ref, FAKE_MODELS.middle.ref);
  });

  it('falls back to tutor when advanced is unset or its connection is missing', async () => {
    const unset = await resolveWith({
      advanced: null,
      tutor: FAKE_MODELS.middle.ref,
      fast: FAKE_MODELS.small.ref,
    });
    assert.deepEqual(unset.capable?.ref, FAKE_MODELS.middle.ref);

    const disconnected = await resolveWith({
      advanced: { connectionId: 'removed-conn', model: 'claude-sonnet-5-6' },
      tutor: FAKE_MODELS.middle.ref,
      fast: FAKE_MODELS.small.ref,
    });
    assert.deepEqual(disconnected.capable?.ref, FAKE_MODELS.middle.ref);
  });

  it('falls back to fast when advanced and tutor are unset, and returns null when none are connected', async () => {
    const fastOnly = await resolveWith({
      advanced: null,
      tutor: null,
      fast: FAKE_MODELS.small.ref,
    });
    assert.deepEqual(fastOnly.capable?.ref, FAKE_MODELS.small.ref);
    assert.equal(fastOnly.tutor, null);

    const none = await resolveWith({ advanced: null, tutor: null, fast: null });
    assert.equal(none.capable, null);

    const emptyKv = await resolveWith(null);
    assert.equal(emptyKv.capable, null);
  });
});

describe('checkTranslation', () => {
  const VALID_PAYLOAD = {
    verdict: 'better' as const,
    best: 'havai fişek',
    alternatives: [{ text: 'havai fişek gösterisi', nuance: 'Use this when referring specifically to a fireworks show.' }],
    note: 'WikDict gave the phrase for a fireworks show, whereas Feuerwerk on its own is simply havai fişek.',
    example: { target: 'Yılbaşında havai fişek izledik.', gloss: 'An Silvester haben wir Feuerwerk geschaut.' },
  };

  function makeChecker(script: FakeScript, opts: { model?: TutorModel | null; explainIn?: ExplainLang } = {}) {
    const port = createFakeModelPort(script);
    const { model = CAPABLE_MODEL, explainIn = 'en' } = opts;
    const check = createCheckTranslation({
      port,
      info: UNTESTED_INFO,
      capableModel: async () => model,
      explainIn: async () => explainIn,
    });
    return { check, port };
  }

  it('builds a clean prompt without em dashes and includes all shown sources', () => {
    const prompt = buildCheckTranslationPrompt({
      source: 'Feuerwerk',
      from: 'de',
      to: 'tr',
      shown: [
        { text: 'havai fişek gösterisi', source: 'device' },
        { text: 'havai fişek', source: 'guess' },
      ],
      isWord: true,
      explainIn: 'de',
    });
    assert.match(prompt.system, /German to Turkish/u);
    assert.match(prompt.system, /in German/u);
    assert.doesNotMatch(prompt.system, /\u2014/u);
    const user = prompt.messages[0]?.content ?? '';
    assert.match(user, /<source>\nFeuerwerk\n<\/source>/u);
    assert.match(user, /\[WikDict\] havai fişek gösterisi/u);
    assert.match(user, /\[Machine guess\] havai fişek/u);
    assert.equal(findForbiddenKeyword(checkTranslationJsonSchema), null);
  });

  it('parses strict JSON, fenced JSON, defaults missing optional fields, and sanitizes em dashes', () => {
    const strict = parseCheckTranslation(JSON.stringify(VALID_PAYLOAD));
    assert.deepEqual(strict, VALID_PAYLOAD);

    const fenced = parseCheckTranslation(
      'Here is the evaluation:\n```json\n' +
        JSON.stringify({
          verdict: 'partly',
          best: '  havai fişek  ',
          note: 'Good for an event \u2014 too narrow for the word alone.',
        }) +
        '\n```',
    );
    assert.deepEqual(fenced, {
      verdict: 'partly',
      best: 'havai fişek',
      alternatives: [],
      note: 'Good for an event, too narrow for the word alone.',
      example: null,
    });

    assert.equal(parseCheckTranslation('not json at all'), null);
    assert.equal(parseCheckTranslation(JSON.stringify({ verdict: 'invalid', best: 'x', note: 'y' })), null);
  });

  it('calls the port with structured JSON on the first try and returns a marked result', async () => {
    const { check, port } = makeChecker([{ text: JSON.stringify(VALID_PAYLOAD) }]);
    const answer = await check({
      source: 'Feuerwerk',
      from: 'de',
      to: 'tr',
      shown: [{ text: 'havai fişek gösterisi', source: 'device' }],
      isWord: true,
    });
    assert.equal(answer.state, 'ok');
    assert.deepEqual(answer.value, VALID_PAYLOAD);
    assert.equal(answer.mark.model, CAPABLE_MODEL.label);
    assert.equal(port.asked.length, 1);
    assert.equal(port.asked[0]?.request.purpose, 'tutor:check-translation');
    assert.equal(port.asked[0]?.request.thinking, 'off');
    assert.deepEqual(port.asked[0]?.request.json, CHECK_TRANSLATION_JSON);
    assert.deepEqual(port.asked[0]?.request.langs, ['de', 'tr', 'en']);
  });

  it('retries once at temperature 0.1 without json mode after malformed first output', async () => {
    const { check, port } = makeChecker([{ text: 'oops, not valid json' }, { text: JSON.stringify(VALID_PAYLOAD) }]);
    const answer = await check({
      source: 'Feuerwerk',
      from: 'de',
      to: 'tr',
      shown: [{ text: 'havai fişek gösterisi', source: 'device' }],
      isWord: true,
    });
    assert.equal(answer.state, 'ok');
    assert.deepEqual(answer.value, VALID_PAYLOAD);
    assert.equal(port.asked.length, 2);
    assert.deepEqual(port.asked[0]?.request.json, CHECK_TRANSLATION_JSON);
    assert.equal(port.asked[1]?.request.json, undefined);
    assert.equal(port.asked[1]?.request.temperature, 0.1);
    assert.match(port.asked[1]?.request.system ?? '', /JSON schema/u);
  });

  it('returns refused markup when both tries return invalid JSON, and guards input length', async () => {
    const { check, port } = makeChecker([{ text: 'bad 1' }, { text: 'bad 2' }]);
    assert.deepEqual(
      await check({ source: 'Feuerwerk', from: 'de', to: 'tr', shown: [], isWord: true }),
      { state: 'refused', failure: 'markup' },
    );
    assert.equal(port.asked.length, 2);

    assert.deepEqual(
      await check({ source: '   ', from: 'de', to: 'tr', shown: [], isWord: true }),
      { state: 'refused', failure: 'too-long' },
    );
    assert.deepEqual(
      await check({ source: 'x'.repeat(601), from: 'de', to: 'tr', shown: [], isWord: false }),
      { state: 'refused', failure: 'too-long' },
    );
    assert.equal(port.asked.length, 2);
  });

  it('returns no-model when no capable model is set and propagates provider errors', async () => {
    const noModel = makeChecker([], { model: null });
    assert.deepEqual(
      await noModel.check({ source: 'Feuerwerk', from: 'de', to: 'tr', shown: [], isWord: true }),
      { state: 'no-model' },
    );

    const offline = makeChecker([{ problem: 'offline' }]);
    assert.deepEqual(
      await offline.check({ source: 'Feuerwerk', from: 'de', to: 'tr', shown: [], isWord: true }),
      { state: 'problem', problem: 'offline' },
    );
    assert.equal(offline.port.asked.length, 1);
  });
});

describe('exploreEntry', () => {
  const VALID_EXPLORE = {
    headword: 'havai fişek',
    summary: 'Everyday Turkish word for fireworks, literally meaning air firework.',
    related: [
      { term: 'havai fişek gösterisi', gloss: 'Feuerwerksshow', kind: 'compound' as const, note: 'Used for an organized display.' },
      { term: 'havai fişek atmak', gloss: 'Feuerwerk zünden', kind: 'verb' as const, note: null },
      { term: 'maytap', gloss: 'Wunderkerze', kind: 'related' as const, note: null },
      { term: 'kutlama', gloss: 'Feier', kind: 'collocation' as const, note: null },
    ],
    examples: [
      { target: 'Bayramda gökyüzünde havai fişekler patladı.', gloss: 'Am Feiertag explodierten Feuerwerke am Himmel.' },
      { target: 'Çocuklar havai fişekleri izlemeyi seviyor.', gloss: 'Die Kinder schauen gern Feuerwerk an.' },
    ],
    watchOut: 'Singular havai fişek is already used collectively for fireworks.',
  };

  function makeExplorer(script: FakeScript, opts: { model?: TutorModel | null; explainIn?: ExplainLang } = {}) {
    const port = createFakeModelPort(script);
    const { model = CAPABLE_MODEL, explainIn = 'en' } = opts;
    const explore = createExploreEntry({
      port,
      info: UNTESTED_INFO,
      capableModel: async () => model,
      explainIn: async () => explainIn,
    });
    return { explore, port };
  }

  it('builds prompts and expands in studied language for both lookup directions (de -> tr and tr -> de)', async () => {
    const directPrompt = buildExploreEntryPrompt({
      source: 'Feuerwerk',
      from: 'de',
      to: 'tr',
      studied: 'tr',
      translation: 'havai fişek',
      isWord: true,
      explainIn: 'en',
      glossLang: 'de',
    });
    assert.match(directPrompt.system, /in Turkish/u);
    assert.match(directPrompt.system, /glosses in German/u);
    assert.doesNotMatch(directPrompt.system, /\u2014/u);
    assert.equal(findForbiddenKeyword(exploreEntryJsonSchema), null);

    const { explore, port } = makeExplorer([{ text: JSON.stringify(VALID_EXPLORE) }, { text: JSON.stringify(VALID_EXPLORE) }]);

    const deToTr = await explore({
      source: 'Feuerwerk',
      from: 'de',
      to: 'tr',
      studied: 'tr',
      translation: 'havai fişek',
      isWord: true,
    });
    assert.equal(deToTr.state, 'ok');
    assert.deepEqual(deToTr.value, VALID_EXPLORE);
    assert.match(port.asked[0]?.request.messages[0]?.content ?? '', /Gloss language: German/u);
    assert.match(port.asked[0]?.request.messages[0]?.content ?? '', /Lookup direction: German to Turkish/u);
    assert.deepEqual(port.asked[0]?.request.json, EXPLORE_ENTRY_JSON);

    const trToDe = await explore({
      source: 'havai fişek',
      from: 'tr',
      to: 'de',
      studied: 'tr',
      translation: 'Feuerwerk',
      isWord: true,
    });
    assert.equal(trToDe.state, 'ok');
    assert.match(port.asked[1]?.request.messages[0]?.content ?? '', /Gloss language: German/u);
    assert.match(port.asked[1]?.request.messages[0]?.content ?? '', /Lookup direction: Turkish to German/u);
    assert.deepEqual(port.asked[1]?.request.langs, ['tr', 'de', 'en']);
  });

  it('normalizes fenced JSON, empty notes, and em dashes, and rejects invalid shapes', () => {
    const fenced = parseExploreEntry(
      '```json\n' +
        JSON.stringify({
          headword: '  ev  ',
          summary: 'House or home \u2014 very common.',
          related: [{ term: 'ev sahibi', gloss: 'host', kind: 'compound', note: '   ' }],
          examples: [{ target: 'Eve gidiyorum.', gloss: 'I am going home.' }],
          watchOut: '',
        }) +
        '\n```',
    );
    assert.deepEqual(fenced, {
      headword: 'ev',
      summary: 'House or home, very common.',
      related: [{ term: 'ev sahibi', gloss: 'host', kind: 'compound', note: null }],
      examples: [{ target: 'Eve gidiyorum.', gloss: 'I am going home.' }],
      watchOut: null,
    });

    assert.equal(parseExploreEntry(JSON.stringify({ ...VALID_EXPLORE, related: [] })), null);
    assert.equal(parseExploreEntry(JSON.stringify({ ...VALID_EXPLORE, examples: [] })), null);
  });

  it('returns no-model when unset and refuses markup after two invalid JSON responses', async () => {
    const noModel = makeExplorer([], { model: null });
    assert.deepEqual(
      await noModel.explore({ source: 'ev', from: 'tr', to: 'en', studied: 'tr', translation: 'house', isWord: true }),
      { state: 'no-model' },
    );

    const bad = makeExplorer([{ text: '{broken' }, { text: '{"headword": "ev"}' }]);
    assert.deepEqual(
      await bad.explore({ source: 'ev', from: 'tr', to: 'en', studied: 'tr', translation: 'house', isWord: true }),
      { state: 'refused', failure: 'markup' },
    );
    assert.equal(bad.port.asked.length, 2);
  });
});

describe('createTutor capable wiring', () => {
  it('uses capableModel when supplied, defaults to model otherwise, and reads explainIn from profile', async () => {
    const store = await storeWith();
    await store.rows.profile.put({ id: 'me', kind: 'person', activeLang: 'tr', explainIn: 'de', lookupsIn: true });
    const port = createFakeModelPort([
      {
        text: JSON.stringify({
          verdict: 'good',
          best: 'ev',
          alternatives: [],
          note: 'Passt genau.',
          example: null,
        }),
      },
    ]);
    const tutor = createTutor({
      store,
      content: EMPTY_CONTENT,
      port,
      check: () => null,
      info: UNTESTED_INFO,
      slotText: ({ key }) => key,
      model: async () => MIDDLE_MODEL,
      capableModel: async () => CAPABLE_MODEL,
      talk: { secondLook: async () => ({ state: 'no-model' }), openTalk: async () => null },
      wishText: ({ key }) => key,
      now: () => NOW,
    });

    assert.equal((await tutor.model())?.label, MIDDLE_MODEL.label);
    assert.equal((await tutor.capableModel())?.label, CAPABLE_MODEL.label);

    const checked = await tutor.checkTranslation({
      source: 'Haus',
      from: 'de',
      to: 'tr',
      shown: [{ text: 'ev', source: 'list' }],
      isWord: true,
    });
    assert.equal(checked.state, 'ok');
    assert.equal(checked.mark.model, CAPABLE_MODEL.label);
    assert.deepEqual(port.asked[0]?.ref, CAPABLE_MODEL.ref);
    assert.match(port.asked[0]?.request.system ?? '', /in German/u);

    const fallbackTutor = createTutor({
      store,
      content: EMPTY_CONTENT,
      port,
      check: () => null,
      info: UNTESTED_INFO,
      slotText: ({ key }) => key,
      model: async () => MIDDLE_MODEL,
      talk: { secondLook: async () => ({ state: 'no-model' }), openTalk: async () => null },
      wishText: ({ key }) => key,
      now: () => NOW,
    });
    assert.equal((await fallbackTutor.capableModel())?.label, MIDDLE_MODEL.label);
  });
});
