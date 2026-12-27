/** Which screen and which notice the maker's page shows for a run, and the small rules around it. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { madeCoursePath, newCourseAddress, readNewIntent } from '#app/lib/own-course/addresses';
import { createConnectReturn, returnPath } from '#app/lib/own-course/connect-return';
import { startConnect } from '#app/lib/own-course/connect';
import { guessPrice, longUsd } from '#app/lib/own-course/estimate';
import { allowMoreUsd, HALTS, haltOf, type HaltInput } from '#app/lib/own-course/halt';
import { keepMade } from '#app/lib/own-course/keep-made';
import { screenOf } from '#app/lib/own-course/maker-screen-of';
import { accountLine } from '#app/lib/own-course/account-line';
import { isStillWaiting, startsWaiting } from '#app/lib/own-course/go-pending';
import { DEFAULT_LIMIT_USD, DEFAULT_MODELS, isModelId, LIMITS_USD, sameCompany } from '#app/lib/own-course/model-choice';
import type { OwnCourse } from '#app/lib/own-course/format';
import { modelName } from '#app/lib/own-course/model-names';
import { partState } from '#app/lib/own-course/part-line-of';
import { RUN_PROBLEMS } from '#app/lib/own-course/problem';
import { NOT_STARTED } from '#app/lib/own-course/run';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import en from '#app/locales/en/own.json';
import { MODELS } from './fixtures';

function runOf(patch: Partial<RunView>): RunView {
  return {
    status: 'planned',
    wish: { request: 'the gossip tense', lang: 'tr', explainIn: 'en', level: null },
    models: MODELS,
    size: 'course',
    startedAt: 0,
    rewrite: null,
    plan: {
      answer: 'course',
      reply: null,
      choices: null,
      title: 't',
      goal: 'g',
      name: 'n',
      level: 'A2',
      assumes: [],
      notHere: '',
      tags: [],
      rough: false,
      parts: [],
    },
    reply: null,
    parts: [],
    spentUsd: 0,
    limitUsd: 2,
    estimateUsd: null,
    restUsd: null,
    allowUsd: null,
    isFree: false,
    problem: null,
    problemAt: null,
    isLost: false,
    course: null,
    ...patch,
  };
}

const screen = (run: RunView | null, more: { wantsNew?: boolean; isPasting?: boolean; isReady?: boolean } = {}) =>
  screenOf({ isReady: true, wantsNew: false, isPasting: false, ...more, run });

describe('the screen for a run', () => {

  it('waits until the maker has said what it kept', () => {
    assert.equal(screen(null, { isReady: false }), 'loading');
  });

  it('shows the wish, or the paste steps, without a run', () => {
    assert.equal(screen(null), 'wish');
    assert.equal(screen(null, { isPasting: true }), 'paste');
  });

  it('follows the status of the run', () => {
    const expected = [
      ['planning', 'planning'],
      ['question', 'question'],
      ['refused', 'refused'],
      ['planned', 'plan'],
      ['making', 'writing'],
      ['stopped', 'writing'],
      ['done', 'saving'],
    ] as const;
    for (const [status, name] of expected) assert.equal(screen(runOf({ status })), name, status);
  });

  it('asks before a paid run is replaced, and not for a question or a no', () => {
    assert.equal(screen(runOf({ status: 'planned' }), { wantsNew: true }), 'open-run');
    assert.equal(screen(runOf({ status: 'making' }), { wantsNew: true }), 'open-run');
    assert.equal(screen(runOf({ status: 'stopped' }), { wantsNew: true }), 'open-run');
    assert.equal(screen(runOf({ status: 'stopped', plan: null }), { wantsNew: true }), 'wish');
    assert.equal(screen(runOf({ status: 'question' }), { wantsNew: true }), 'wish');
    assert.equal(screen(runOf({ status: 'done' }), { wantsNew: true }), 'saving');
  });
});

const halt = (problem: RunView['problem'], more: Partial<HaltInput> = {}) =>
  haltOf({ problem, isLost: false, reach: 'ready', place: 'cloud', leftUsd: null, ...more });

describe('the notice for a run that stands still', () => {

  it('has one for every problem, but none for a failed part', () => {
    for (const problem of RUN_PROBLEMS) {
      assert.equal(halt(problem) === null, problem === 'part-failed', problem);
      assert.equal(halt(problem, { reach: 'none' }) === null, problem === 'part-failed', problem);
    }
  });

  it('has a text for every line of it', () => {
    for (const { title, body } of Object.values(HALTS)) for (const key of [title, ...body]) assert.ok(key in en, key);
  });

  it('knows a closed tab with and without a key on the device', () => {
    assert.equal(halt(null), 'back');
    assert.equal(halt(null, { reach: 'needs-key' }), 'gone');
    assert.equal(halt('needs-key', { reach: 'needs-key' }), 'gone');
    assert.equal(halt('key-rejected', { reach: 'needs-key' }), 'key');
  });

  it('says "connected again" once a model is there, also in place of the one that failed', () => {
    assert.equal(halt('not-connected', { reach: 'none' }), 'noConnection');
    assert.equal(halt('not-connected'), 'connected');
    assert.equal(halt('key-rejected', { place: null }), 'connected');
    assert.equal(halt('stopped', { place: null }), 'user');
  });

  it('tells an empty account from a spent key', () => {
    assert.equal(halt('no-funds'), 'money');
    assert.equal(halt('no-funds', { leftUsd: 0 }), 'keyLimit');
  });

  it('never goes on by itself after a question that may have been paid', () => {
    assert.equal(halt('offline'), 'offline');
    assert.equal(halt('offline', { isLost: true }), 'lost');
    assert.ok(HALTS.lost.actions.length > 0);
  });

  it('takes a cut answer at home for a small window', () => {
    assert.equal(halt('cut-off'), 'failed');
    assert.equal(halt('cut-off', { place: 'this-computer' }), 'window');
  });

  it('allows at least something more', () => {
    assert.equal(allowMoreUsd({ allowUsd: 0.4 }), 0.4);
    assert.equal(allowMoreUsd({ allowUsd: 0 }), 0.5);
    assert.equal(allowMoreUsd({ allowUsd: null }), 0.5);
  });

  it('says "not ready" only for too few good exercises', () => {
    const part = { ...NOT_STARTED, title: 'p', step: 'failed' as const };
    assert.equal(partState(part, { status: 'stopped', problem: 'part-failed' }), 'failed');
    assert.equal(partState(part, { status: 'stopped', problem: null }), 'failed');
    assert.equal(partState(part, { status: 'stopped', problem: 'unreachable' }), 'notYet');
    assert.equal(partState({ ...part, step: 'waiting' }, { status: 'making', problem: null }), 'writing');
  });
});

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

describe('the return from OpenRouter', () => {
  it('takes the code once, out of the address, and sends it once', async () => {
    const storage = memoryStorage();
    const address = new URL(await startConnect({ origin: 'https://app.test', stay: true, back: '/practice/own/new', storage }));
    const state = address.searchParams.get('state') ?? '';
    const replaced: string[] = [];
    const returned = createConnectReturn();
    const input = { address: `https://app.test/settings/connect?code=abc&state=${state}`, replace: (path: string) => void replaced.push(path), storage };

    returned.take(input);
    returned.take(input);
    assert.deepEqual(replaced, ['/settings/connect']);

    const sent: unknown[] = [];
    returned.send((command) => sent.push(command));
    returned.send((command) => sent.push(command));
    assert.equal(sent.length, 1);
    assert.equal(returned.read()?.back, '/practice/own/new');
  });

  it('leaves another address alone, and sends nothing after a reload', () => {
    const replaced: string[] = [];
    const returned = createConnectReturn();
    returned.take({ address: 'https://app.test/?code=abc', replace: (path) => void replaced.push(path), storage: memoryStorage() });
    assert.equal(returned.read(), null);
    returned.take({ address: 'https://app.test/settings/connect', replace: (path) => void replaced.push(path), storage: memoryStorage() });
    const sent: unknown[] = [];
    returned.send((command) => sent.push(command));
    assert.deepEqual(sent, []);
    assert.equal(returnPath(returned.read()), '/settings#model');
  });
});

const perMillion = (prompt: number, completion: number) => ({ prompt: prompt / 1e6, completion: completion / 1e6 });

describe('the choice of models and the limit', () => {
  it('starts with two companies and a limit from the list', () => {
    assert.equal(sameCompany(DEFAULT_MODELS), null);
    assert.ok(LIMITS_USD.some((usd) => usd === DEFAULT_LIMIT_USD));
  });

  it('says when both come from one company', () => {
    assert.equal(sameCompany({ advanced: 'google/a', fast: 'google/b' }), 'Google');
    assert.equal(sameCompany({ advanced: 'acme/a', fast: 'acme/b' }), 'acme');
  });

  it('names a listed model, and shows the id of another', () => {
    assert.equal(modelName(DEFAULT_MODELS.fast), 'Gemini 3.8 Flash');
    assert.equal(modelName('acme/new-1'), 'acme/new-1');
    assert.ok(isModelId('acme/new-1:free'));
    assert.ok(!isModelId('new-1'));
  });

  it('splits a usual course between the two models', () => {
    const price = guessPrice({ advanced: { prompt: 2e-6, completion: 10e-6 }, fast: { prompt: 1e-6, completion: 4e-6 } }, 'course');
    assert.ok(price !== null);
    assert.ok(Math.abs(price.writerUsd + price.checkerUsd - (price.planUsd + 3 * price.partUsd)) < 1e-12);
    assert.equal(guessPrice({ advanced: { prompt: 2e-6, completion: 10e-6 }, fast: undefined }, 'course'), null, 'an unknown price is not 0');
  });

  it('says what a model that thinks for long can cost, and never more than the limit', () => {
    assert.ok(Math.abs(longUsd(0.1, 2) - 0.3) < 1e-12);
    assert.equal(longUsd(1, 2), 2);
  });

  it('is near what real runs cost: the middle for one lesson, and three times that for the longest of them', () => {
    // Dollars after the plan, runs of 2026-12-27: Sonnet 5.6 with Gemini (3 parts), DeepSeek V4 Pro, Qwen 3.8 27B, Kimi K3.2 Flash.
    const runs = [
      { advanced: perMillion(2, 10), fast: perMillion(0.75, 3.75), size: 'course', real: 0.5355 },
      { advanced: perMillion(0.89, 1.51), fast: perMillion(0.05, 0.24), size: 'lesson', real: 0.0663 },
      { advanced: perMillion(0.04, 1.5), fast: perMillion(0.04, 1.5), size: 'lesson', real: 0.0913 },
      { advanced: perMillion(0.3, 1.2), fast: perMillion(0.3, 1.2), size: 'lesson', real: 0.0132 },
    ] as const;
    for (const { advanced, fast, size, real } of runs) {
      const rest = guessPrice({ advanced, fast }, size)?.restUsd ?? 0;
      assert.ok(real <= longUsd(rest, 2), `${real} is more than three times ${rest}`);
      assert.ok(real >= rest / 3, `${real} is less than a third of ${rest}`);
    }
  });
});

describe('a finished course', () => {
  // SAFETY: `keepMade` reads the id and the version only, and hands the course on.
  const course = { id: 'a'.repeat(16), version: 1 } as OwnCourse;

  it('is saved before the run is forgotten, and once', async () => {
    const steps: string[] = [];
    const save = async () => void steps.push('save');
    const discard = () => void steps.push('discard');
    await Promise.all([keepMade({ course, save, discard }), keepMade({ course, save, discard })]);
    assert.deepEqual(steps, ['save', 'discard']);
  });

  it('keeps the run when the save fails, and can be tried again', async () => {
    let discarded = 0;
    const discard = () => void (discarded += 1);
    await assert.rejects(keepMade({ course, save: async () => Promise.reject(new Error('full')), discard }));
    assert.equal(discarded, 0);
    await keepMade({ course, save: async () => undefined, discard });
    assert.equal(discarded, 1);
  });
});

describe('the address of a new course', () => {
  it('carries a looked-up wish in the fragment only', () => {
    const address = new URL(newCourseAddress({ wish: 'the word istasyon', lang: 'tr' }), 'https://app.test');
    assert.equal(address.search, '');
    assert.deepEqual(readNewIntent(address.hash), { wish: 'the word istasyon', lang: 'tr', explainIn: null, level: null, size: null });
    assert.equal(readNewIntent(''), null);
  });

  it('carries the whole wish of the tutor, and drops what it does not know', () => {
    const intent = { wish: 'Practise this rule: where', lang: 'tr', explainIn: 'de', level: 'A2', size: 'lesson' } as const;
    assert.deepEqual(readNewIntent(new URL(newCourseAddress(intent), 'https://app.test').hash), intent);
    assert.deepEqual(readNewIntent('#new=1&lang=xx&level=Z9&size=book'), { wish: null, lang: null, explainIn: null, level: null, size: null });
  });

  it('leads to the made course', () => {
    assert.equal(madeCoursePath('abc'), '/practice/own/abc');
  });
});

describe('"Go on" right after "Stop"', () => {
  const stopped = { status: 'stopped', problem: 'stopped' } as const;

  it('waits only after a stop, and only for "go"', () => {
    assert.ok(startsWaiting({ type: 'go' }, stopped));
    assert.ok(!startsWaiting({ type: 'stop' }, stopped));
    assert.ok(!startsWaiting({ type: 'go' }, { status: 'stopped', problem: 'no-funds' }));
    assert.ok(!startsWaiting({ type: 'go' }, { status: 'planned', problem: null }));
  });

  it('lasts while the run still says stopped', () => {
    assert.ok(isStillWaiting(true, { status: 'stopped', problem: 'key-rejected' }));
    assert.ok(!isStillWaiting(true, { status: 'making', problem: null }));
    assert.ok(!isStillWaiting(true, { status: 'done', problem: null }));
    assert.ok(!isStillWaiting(true, null));
    assert.ok(!isStillWaiting(false, stopped));
  });
});

describe('the line of the account in the old settings', () => {
  it('never makes a sentence with a missing number', () => {
    assert.equal(accountLine({ leftUsd: null, limitUsd: null, endsAt: '2027-01-01T00:00:00Z' }).key, 'modelConnectedPlain');
    assert.equal(accountLine({ leftUsd: 4, limitUsd: null, endsAt: null }).key, 'modelConnectedPlain');
    assert.equal(accountLine({ leftUsd: 4, limitUsd: 5, endsAt: null }).key, 'modelConnectedNoEnd');
    assert.equal(accountLine({ leftUsd: 4, limitUsd: 5, endsAt: '2027-01-01T00:00:00Z' }).key, 'modelConnected');
  });
});
