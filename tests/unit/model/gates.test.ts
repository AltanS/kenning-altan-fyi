import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AiGatesMode, GateContext, ModelFeature } from '#app/lib/ai/contracts';
import { AI_GATES_MODE, createGate, GATE_FILE, gatesMode, type GateRecord } from '#app/lib/ai/gates';
import { HAS_MORE_EXAMPLES, HAS_SECOND_ANSWER, HAS_TALK } from '#app/lib/ai/in-build';

const context: GateContext = { modelId: 'm@1', feature: 'translate', target: 'tr', source: 'de' };

function entry(over: Partial<GateRecord> = {}): GateRecord {
  return {
    ...context,
    tier: 'c',
    samples: 60,
    clean: 60,
    wrong: 0,
    misfit: 0,
    promptHash: 'p',
    itemsHash: 'i',
    readBy: 'A Reader',
    readAt: '2026-12-26',
    pass: true,
    ...over,
  };
}

const decide = (mode: AiGatesMode, over: Partial<GateRecord> = {}, asked: GateContext = context) =>
  createGate({ generatedAt: '', entries: [entry(over)] }, mode).decide(asked);

const unread = { readBy: '', readAt: '', pass: false };

const measured = (feature: ModelFeature) => GATE_FILE.entries.some((made) => made.feature === feature);

describe('the gate', () => {
  it('opens only for a reader and a pass', () => {
    assert.equal(decide('enforced'), 'open');
    assert.equal(decide('enforced', { pass: false }), 'closed');
    assert.equal(decide('preview', { pass: false }), 'closed');
    assert.equal(decide('enforced', { readBy: '' }), 'closed');
  });

  it('shows an unread entry in preview only, also a bad one', () => {
    assert.equal(decide('enforced', unread), 'closed');
    assert.equal(decide('preview', unread), 'unread');
    assert.equal(decide('preview', { ...unread, wrong: 20, misfit: 20, clean: 20 }), 'unread');
    assert.equal(decide('preview', { ...unread, samples: 0, clean: 0 }), 'closed');
  });

  it('stays closed for a run that cannot pass, whatever the reader said', () => {
    const cannotPass = '10 of 60 refused, the limit is 10%';
    assert.equal(decide('enforced', { cannotPass }), 'closed');
    assert.equal(decide('preview', { cannotPass }), 'closed');
    assert.equal(decide('enforced', { ...unread, cannotPass }), 'closed');
    assert.equal(decide('preview', { ...unread, cannotPass }), 'unread');
  });

  it('needs model, feature, target and source to match', () => {
    assert.equal(decide('preview', {}, { ...context, modelId: 'm@2' }), 'closed');
    assert.equal(decide('preview', {}, { ...context, feature: 'talk' }), 'closed');
    assert.equal(decide('preview', {}, { ...context, target: 'de' }), 'closed');
    assert.equal(decide('preview', {}, { ...context, source: null }), 'closed');
  });

  it('is enforced for every value but exactly "preview"', () => {
    for (const value of ['', 'true', '1', 'Preview', 'PREVIEW '])
      assert.equal(
        gatesMode(() => value),
        'enforced',
        value,
      );
    assert.equal(
      gatesMode(() => 'preview'),
      'preview',
    );
    // Unset: outside a build the constant does not exist, and reading it throws.
    assert.equal(AI_GATES_MODE, 'enforced');
  });

  it('ships a gate file that parses', () => {
    assert.ok(Array.isArray(GATE_FILE.entries));
  });

  it('has a feature in the build exactly when the gate file has an entry for it', () => {
    const inBuild = { talk: HAS_TALK, 'more-examples': HAS_MORE_EXAMPLES, translate: HAS_SECOND_ANSWER };
    assert.deepEqual(inBuild, {
      talk: measured('talk'),
      'more-examples': measured('more-examples'),
      translate: measured('translate'),
    });
  });
});
