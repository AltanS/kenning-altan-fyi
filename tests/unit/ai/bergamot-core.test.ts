import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createBergamotCore, type BergamotPorts } from '#app/lib/ai/translate/bergamot-core';
import type { BergamotRequest, DirectionFiles } from '#app/lib/ai/translate/bergamot-protocol';
import type { BergamotModule, EmbindVector, TranslationModel } from '#app/vendor/bergamot/bergamot-translator.js';
import { PackFileMissing } from '#app/lib/packs/read';
import { pairKey, type Lang } from '#app/lib/lang';

class List<Item> {
  readonly items: Item[] = [];
  push_back(item: Item): void {
    this.items.push(item);
  }
  delete(): void {}
}

class Texts extends List<string> {}

class Memory {
  getByteArrayView() {
    return { set: () => undefined };
  }
}

/** An engine that writes the direction around the text and notes which models live. */
function fakeEngine() {
  const live: string[] = [];
  const events: string[] = [];
  class Model {
    readonly direction: string;
    constructor(from: string, to: string) {
      this.direction = `${from}-${to}`;
      live.push(this.direction);
      events.push(`load ${this.direction}`);
    }
    delete() {}
  }
  const module: BergamotModule = {
    AlignedMemory: Memory,
    AlignedMemoryList: List,
    TranslationModel: Model,
    BlockingService: class {
      translate(model: TranslationModel, texts: EmbindVector<string>) {
        assert.ok(model instanceof Model);
        assert.ok(texts instanceof Texts);
        events.push(`translate ${model.direction}`);
        const translated = `${model.direction}[${texts.items[0]}]`;
        return { get: () => ({ getTranslatedText: () => translated }), delete: () => undefined };
      }
    },
    VectorString: Texts,
    VectorResponseOptions: List,
    HEAP8: new Int8Array(64),
  };
  const ports: BergamotPorts = {
    load: (options) => {
      assert.equal(options.INITIAL_MEMORY, 41_943_040);
      assert.deepEqual(options.getOrCreateSentenceSegmenter('de').segment('A. B.'), [{ segment: 'A. B.' }]);
      queueMicrotask(options.onRuntimeInitialized);
      return module;
    },
    readFile: async (url) => {
      if (url === 'gone') throw new PackFileMissing(url);
      if (url === 'bad') throw new TypeError('not a gzip file');
      return new ArrayBuffer(4);
    },
  };
  return { ports, live, events };
}

function step(from: Lang, to: Lang): DirectionFiles {
  return { direction: pairKey(from, to), from, to, model: 'm', lex: 'l', vocab: 'v' };
}

function job(route: DirectionFiles[]): BergamotRequest {
  return { id: 1, wasmUrl: 'w', maxBytes: 1, route, text: 'x' };
}

describe('Bergamot core', () => {
  it('translates through two directions and gives the middle step', async () => {
    const core = createBergamotCore(fakeEngine().ports);
    const reply = await core.answer(job([step('de', 'en'), step('en', 'tr')]));
    assert.deepEqual(reply, { id: 1, ok: true, text: 'en-tr[de-en[x]]', via: 'de-en[x]', heapBytes: 64 });
  });

  it('loads every direction of a route before the first translation, and no model after it', async () => {
    const engine = fakeEngine();
    const core = createBergamotCore(engine.ports);
    await core.answer(job([step('de', 'en'), step('en', 'tr')]));
    await core.answer(job([step('de', 'en'), step('en', 'tr')]));
    assert.deepEqual(engine.events.slice(0, 3), ['load de-en', 'load en-tr', 'translate de-en']);
    assert.deepEqual(engine.live, ['de-en', 'en-tr']);
  });

  it('refuses a second route, because its model would lie in memory that was used', async () => {
    const engine = fakeEngine();
    const core = createBergamotCore(engine.ports);
    await core.answer(job([step('de', 'en')]));
    const reply = await core.answer(job([step('en', 'tr')]));
    assert.equal(reply.ok, false);
    assert.deepEqual(engine.live, ['de-en']);
  });

  it('loads a route once when two jobs arrive at once', async () => {
    const engine = fakeEngine();
    const core = createBergamotCore(engine.ports);
    await Promise.all([core.answer(job([step('de', 'en')])), core.answer(job([step('de', 'en')]))]);
    assert.deepEqual(engine.live, ['de-en']);
  });

  it('says that a file is gone', async () => {
    const core = createBergamotCore(fakeEngine().ports);
    const reply = await core.answer(job([{ ...step('de', 'en'), lex: 'gone' }]));
    assert.equal(reply.ok, false);
    assert.equal(reply.ok ? null : reply.reason, 'evicted');
  });

  it('does not call a file gone that is here but cannot be read', async () => {
    const core = createBergamotCore(fakeEngine().ports);
    const reply = await core.answer(job([{ ...step('de', 'en'), lex: 'bad' }]));
    assert.equal(reply.ok ? 'ok' : reply.reason, null);
  });
});
