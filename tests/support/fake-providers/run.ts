/**
 * Serves one fake provider until it is stopped, for a check in a real browser:
 *   node --import tsx tests/support/fake-providers/run.ts openai 4801 [no-cors] [hidden-errors] [hidden-retry-after]
 * The model picks the case ("case:rate-limit-then-ok", see cases.ts), and the good key is "test-key".
 */
import { PROVIDER_IDS } from '#app/lib/ai/model/port';
import { createFakeProvider } from './any';
import { serveFake } from './serve';

const [name, port, ...switches] = process.argv.slice(2);
const provider = PROVIDER_IDS.find((id) => id === name);
if (provider === undefined || !(Number(port) > 0)) throw new Error('see the usage at the top of the file');
const { baseUrl } = await serveFake({
  fake: createFakeProvider(provider),
  port: Number(port),
  allowsOrigins: !switches.includes('no-cors'),
  sees: { errors: !switches.includes('hidden-errors'), retryAfter: !switches.includes('hidden-retry-after') },
});
console.info(provider + ' stands at ' + baseUrl);
