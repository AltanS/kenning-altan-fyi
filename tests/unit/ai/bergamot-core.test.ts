import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createBergamotCore, type BergamotPorts } from '#app/lib/ai/translate/bergamot-core';
import type { BergamotRequest, DirectionFiles } from '#app/lib/ai/translate/bergamot-protocol';
import type { BergamotModule, EmbindVector, TranslationModel } from '#app/vendor/bergamot/bergamot-translator.js';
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
  const deleted: string[] = [];
  class Model {
    readonly direction: string;
    constructor(from: string, to: string) {
      this.direction = `${from}-${to}`;
      live.push(this.direction);
    }
    delete() {
      deleted.push(this.direction);
      live.splice(live.indexOf(this.direction), 1);
    }
  }
  const module: BergamotModule = {
    AlignedMemory: Memory,
    AlignedMemoryList: List,
    TranslationModel: Model,
    BlockingService: class {
      translate(model: TranslationModel, texts: EmbindVector<string>) {
        assert.ok(model instanceof Model);
        assert.ok(texts instanceof Texts);
        const translated = `${model.direction}[${texts.items[0]}]`;
        return { get: () => ({ getTranslatedText: () => translated }), delete: () => undefined };
      }
    },
    VectorString: Texts,
    VectorResponseOptions: List,
  };
  const ports: BergamotPorts = {
    load: (options) => {
      assert.equal(options.INITIAL_MEMORY, 41_943_040);
      assert.deepEqual(options.getOrCreateSentenceSegmenter('de').segment('A. B.'), [{ segment: 'A. B.' }]);
      queueMicrotask(options.onRuntimeInitialized);
      return module;
    },
    readFile: async (url) => {
      if (url === 'gone') throw new Error('not there');
      return new ArrayBuffer(4);
    },
  };
  return { ports, live, deleted };
}

function step(from: Lang, to: Lang): DirectionFiles {
  return { direction: pairKey(from, to), from, to, model: 'm', lex: 'l', vocab: 'v' };
}

function job(route: DirectionFiles[], maxDirections = 2): BergamotRequest {
  return { id: 1, wasmUrl: 'w', maxDirections, route, text: 'x' };
}

describe('Bergamot core', () => {
  it('translates through two directions and gives the middle step', async () => {
    const core = createBergamotCore(fakeEngine().ports);
    const reply = await core.answer(job([step('de', 'en'), step('en', 'tr')]));
    assert.deepEqual(reply, { id: 1, ok: true, text: 'en-tr[de-en[x]]', via: 'de-en[x]' });
  });

  it('deletes the least recently used direction when the limit is reached', async () => {
    const engine = fakeEngine();
    const core = createBergamotCore(engine.ports);
    await core.answer(job([step('de', 'en')]));
    await core.answer(job([step('en', 'tr')]));
    await core.answer(job([step('de', 'en')]));
    await core.answer(job([step('es', 'en')]));
    assert.deepEqual(engine.deleted, ['en-tr']);
    assert.deepEqual(engine.live, ['de-en', 'es-en']);
  });

  it('keeps the limit when two jobs arrive at once', async () => {
    const engine = fakeEngine();
    const core = createBergamotCore(engine.ports);
    await Promise.all([core.answer(job([step('de', 'en')], 1)), core.answer(job([step('en', 'tr')], 1))]);
    assert.deepEqual(engine.live, ['en-tr']);
  });

  it('says that a file is gone', async () => {
    const core = createBergamotCore(fakeEngine().ports);
    const reply = await core.answer(job([{ ...step('de', 'en'), lex: 'gone' }]));
    assert.equal(reply.ok, false);
    assert.equal(reply.ok ? null : reply.reason, 'evicted');
  });
});
