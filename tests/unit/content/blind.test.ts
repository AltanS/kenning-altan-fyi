/** The blind solve against a fake OpenAI-compatible endpoint on the loopback address. No real model is called. */
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { z } from 'zod';

import { blindConfig } from '../../../scripts/content/checks/blind.ts';
import { expand } from '../../../scripts/content/engine.ts';
import { messages, NO_TOOLS, outcomesOf, readUnit, writeTree } from './harness.ts';

const requestSchema = z.object({ model: z.string(), messages: z.array(z.object({ role: z.string(), content: z.string() })) });
const taskSchema = z.object({
  meaningLanguage: z.string(),
  exercises: z.array(z.looseObject({ id: z.string(), otherOrders: z.array(z.string()).optional() })),
});

const unit = readUnit('tr');
const byId = new Map(unit.items.map((item) => [item.id, item]));
const seen: { model: string; meaning: string; authorization: string | undefined; prompt: string }[] = [];
const WRONG_ID = unit.items.find((item) => item.type === 'form')?.id ?? '';
const ORDER_ID = unit.items.find((item) => item.type === 'order')?.id ?? '';

let server: Server;
let baseUrl = '';

/** Answers every exercise with its key, except one planted wrong answer and one planted extra order. */
before(async () => {
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      const { model, messages: chat } = requestSchema.parse(JSON.parse(body));
      const prompt = chat.at(-1)?.content ?? '';
      const task = taskSchema.parse(JSON.parse(prompt));
      seen.push({ model, meaning: task.meaningLanguage, authorization: request.headers.authorization, prompt });
      const items = task.exercises.map((exercise) => {
        const isPlanted = model === 'beta/two' && task.meaningLanguage === 'de';
        const key = expand(byId.get(exercise.id)?.accepted[0] ?? '', 'tr')[0];
        const answers = [isPlanted && exercise.id === WRONG_ID ? 'yanlış' : key];
        return isPlanted && exercise.id === ORDER_ID ? { id: exercise.id, answers, alsoRight: exercise.otherOrders?.slice(0, 1) } : { id: exercise.id, answers };
      });
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ choices: [{ message: { content: `\`\`\`json\n${JSON.stringify({ items })}\n\`\`\`` } }] }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = z.object({ port: z.number() }).parse(server.address());
  baseUrl = `http://127.0.0.1:${address.port}/v1`;
});

after(() => {
  server.close();
});

describe('the blind solve', () => {
  it('asks each model once per meaning language, without the key, and reports what is no key', async () => {
    const config = blindConfig({ BLIND_BASE_URL: baseUrl, BLIND_MODELS: 'alpha/one,beta/two', BLIND_API_KEY: 'placeholder-key' });
    const found = messages(await outcomesOf(writeTree(unit), { ...NO_TOOLS, blind: config }), 'blind2');

    assert.equal(seen.length, 6);
    assert.deepEqual([...new Set(seen.map((call) => call.meaning))].toSorted(), ['de', 'en', 'es']);
    assert.ok(seen.every((call) => call.authorization === 'Bearer placeholder-key'));
    assert.ok(seen.every((call) => !/"accepted"|"wrong"/u.test(call.prompt)), 'the key never leaves');
    assert.equal(found.length, 2, found.join('\n'));
    assert.ok(found.some((message) => message.startsWith(`${WRONG_ID}: beta/two, meaning in de: answered "yanlış"`)));
    assert.ok(found.some((message) => message.startsWith(`${ORDER_ID}: beta/two, meaning in de: also right`)));
  });

  it('refuses one model family, and says so instead of passing', () => {
    const config = blindConfig({ BLIND_BASE_URL: baseUrl, BLIND_MODELS: 'alpha/one,alpha/two' });
    assert.ok('reason' in config);
  });
});
