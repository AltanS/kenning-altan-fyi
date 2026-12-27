/** The portable form of a schema, held against every schema that this app sends to a model. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { z } from 'zod';

import { dialectOf, type ProviderId } from '#app/lib/ai/model/port';
import { complaintIn, mayLackSchemas, problemOf, refusedField } from '#app/lib/ai/model/problems';
import { portableSchema, schemaName, withoutFence } from '#app/lib/ai/model/schema';
import type { JsonValue } from '#app/lib/json';
import { partDraft, planDraft, rulingDraft, solverDraft, wholeDraft, wrongCheckDraft } from '#app/lib/own-course/draft';

const read = (provider: ProviderId, { status, body }: { status: number; body: JsonValue }) => {
  const complaint = complaintIn(body, status);
  return { complaint, problem: problemOf(complaint, dialectOf(provider)) };
};

const fieldIn = (message: string) => refusedField(complaintIn({ error: { message } }, 400));

const maySchema = (provider: ProviderId, status: number) => mayLackSchemas(complaintIn(null, status), { provider, problem: 'failed' });

describe('a schema that every provider takes', () => {
  for (const [name, schema] of Object.entries({ planDraft, partDraft, solverDraft, rulingDraft, wrongCheckDraft, wholeDraft })) {
    it('is ' + name, () => {
      const written = portableSchema(schema);
      assert.equal(written.type, 'object');
      assert.equal('$schema' in written, false);
    });
  }

  const REFUSED: readonly { why: RegExp; schema: z.ZodType }[] = [
    { why: /object at its root/u, schema: z.array(z.string()) },
    { why: /optional field "a" at \$/u, schema: z.strictObject({ a: z.string().optional() }) },
    { why: /open object at \$\.a/u, schema: z.strictObject({ a: z.looseObject({ b: z.string() }) }) },
    { why: /"minLength" at \$\.a\[\]/u, schema: z.strictObject({ a: z.array(z.string().min(1)) }) },
    { why: /"oneOf" at \$\.a/u, schema: z.strictObject({ a: z.discriminatedUnion('t', [z.strictObject({ t: z.literal('x') }), z.strictObject({ t: z.literal('y') })]) }) },
    { why: /"maximum" at \$\.a\|0/u, schema: z.strictObject({ a: z.number().max(3).nullable() }) },
    { why: /without properties at \$\.a/u, schema: z.strictObject({ a: z.record(z.string(), z.string()) }) },
  ];
  for (const { why, schema } of REFUSED) it('is not one with ' + why.source, () => assert.throws(() => portableSchema(schema), why));

  it('has a name that every provider takes', () => assert.equal(schemaName('part:1.1'), 'part_1_1'));

  it('comes back without the fence around it', () => {
    for (const text of ['```json\n{"a":1}\n```', '```\n{"a":1}```', ' {"a":1}\n']) assert.equal(withoutFence(text), '{"a":1}');
  });
});

describe('the meaning of an error', () => {
  it('is found in the words of real servers', () => {
    const real = [
      // Ollama 0.33 packs the error of its engine into a text.
      { provider: 'ollama', status: 400, body: { error: { message: '{"error":{"code":400,"message":"request (9012 tokens) exceeds the available context size (4096 tokens), try increasing it","type":"exceed_context_size_error"}}', type: 'invalid_request_error', param: null, code: null } }, problem: 'too-long' },
      { provider: 'ollama', status: 404, body: { error: { message: "model 'nope' not found", type: 'not_found_error', param: null, code: null } }, problem: 'model-not-found' },
      { provider: 'mistral', status: 401, body: { detail: 'Missing or unsupported credentials' }, problem: 'key-rejected' },
      { provider: 'google', status: 400, body: [{ error: { code: 400, message: 'Missing or invalid Authorization header.', status: 'INVALID_ARGUMENT' } }], problem: 'key-rejected' },
      { provider: 'openrouter', status: 401, body: { error: { message: 'No cookie auth credentials found', code: 401 } }, problem: 'key-rejected' },
    ] as const;
    for (const { provider, status, body, problem } of real) assert.equal(read(provider, { status, body: JSON.parse(JSON.stringify(body)) }).problem, problem, provider);
  });

  it('tells an empty account from a limit, and a refusal from a key', () => {
    assert.equal(read('openrouter', { status: 403, body: { error: { code: 403, message: 'Key limit exceeded (total limit)' } } }).problem, 'no-funds');
    assert.equal(read('openrouter', { status: 403, body: { error: { code: 403, message: 'Your input was flagged', metadata: { error_type: 'content_policy_violation' } } } }).problem, 'refused');
    assert.equal(read('google', { status: 403, body: [{ error: { code: 403, message: 'Your API key was reported as leaked.', status: 'PERMISSION_DENIED' } }] }).problem, 'key-rejected');
    assert.equal(read('google', { status: 400, body: [{ error: { code: 400, message: 'Unknown name "x"', status: 'INVALID_ARGUMENT' } }] }).problem, 'failed');
  });

  it('is still read from the status when the body is a page', () => {
    assert.equal(read('custom', { status: 502, body: null }).problem, 'overloaded');
  });

  it('has the wait that Google hides in the body', () => {
    const details: JsonValue = [{ '@type': 'x/ErrorInfo', reason: 'RATE_LIMIT_EXCEEDED' }, { '@type': 'x/RetryInfo', retryDelay: '34.07s' }];
    const body = [{ error: { code: 429, message: 'Quota', status: 'RESOURCE_EXHAUSTED', details } }];
    assert.equal(read('google', { status: 429, body }).complaint.retryAfterMs, 34_070);
  });

  it('names the field that is not taken', () => {
    assert.equal(fieldIn("Unsupported value: 'reasoning_effort' does not support 'none' with this model."), 'effort');
    assert.equal(fieldIn('"gemma3:4b" does not support thinking'), 'effort');
    assert.equal(fieldIn("Unsupported parameter: 'temperature' is not supported with this model."), 'temperature');
    assert.equal(fieldIn('Something else'), null);
    assert.equal(refusedField(complaintIn({ error: { message: 'reasoning' } }, 500)), null);
  });

  it('reads OpenRouter error.metadata.raw for both upstream JSON and plain text', () => {
    const rawJson = JSON.stringify({ error: { type: 'invalid_request_error', message: 'temperature is not supported' } });
    const c1 = complaintIn({ error: { code: 400, message: 'Provider returned error', metadata: { raw: rawJson } } }, 400);
    assert.equal(refusedField(c1), 'temperature');
    const rawFunds = JSON.stringify({ error: { code: 'credit_balance_exhausted', message: 'No balance' } });
    assert.equal(read('openrouter', { status: 400, body: { error: { code: 400, message: 'Provider returned error', metadata: { raw: rawFunds } } } }).problem, 'no-funds');
    assert.equal(read('openrouter', { status: 400, body: { error: { code: 400, message: 'Provider returned error', metadata: { raw: 'context length exceeded' } } } }).problem, 'too-long');
  });

  it('may be the schema only where that is possible', () => {
    assert.deepEqual([maySchema('custom', 422), maySchema('openrouter', 503), maySchema('google', 503), maySchema('custom', 500)], [true, true, false, false]);
  });
});
