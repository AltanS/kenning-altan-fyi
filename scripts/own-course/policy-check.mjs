/**
 * In a real Chrome, against a running production build: neither the page nor the maker can reach a provider, and the
 * maker still starts under its policy. Only a gate goes out (tests/unit/ai/gate-*.test.ts).
 *   PUPPETEER=<path to puppeteer-core.js> CHROME=<path> node scripts/own-course/policy-check.mjs <origin> <profile dir>
 */
import { readdirSync } from 'node:fs';

const [origin, profile] = process.argv.slice(2);
const { default: puppeteer } = await import(process.env.PUPPETEER);
const files = readdirSync('build/client/assets');
const maker = files.filter((name) => name.startsWith('own-course-maker.worker-'));
if (maker.length !== 1) throw new Error(`expected one built maker, found ${maker.length}`);

const browser = await puppeteer.launch({ executablePath: process.env.CHROME, headless: true, userDataDir: profile });
const failures = [];
const check = (name, ok, seen) => {
  console.log(ok ? 'ok  ' : 'FAIL', name, seen);
  if (!ok) failures.push(name);
};
try {
  const page = await browser.newPage();
  await page.goto(origin, { waitUntil: 'networkidle0' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: 'networkidle0' });

  const fromPage = await page.evaluate(async () => {
    const violations = [];
    document.addEventListener('securitypolicyviolation', (event) => violations.push(event.violatedDirective));
    const reached = await fetch('https://openrouter.ai/api/v1/models').then(() => true, () => false);
    await new Promise((resolve) => setTimeout(resolve, 200));
    return { reached, violations, controlled: navigator.serviceWorker.controller !== null };
  });
  check('the service worker controls the page', fromPage.controlled, '');
  check('the page is blocked', !fromPage.reached && fromPage.violations.includes('connect-src'), JSON.stringify(fromPage));

  const kept = await page.evaluate(async (path) => (await caches.match(path))?.headers.get('content-security-policy') ?? null, `/assets/${maker[0]}`);
  check('the kept copy of the maker has its policy', kept === "default-src 'none'; script-src 'self'", kept);
  const others = await page.evaluate(
    async (names) => Promise.all(names.map(async (name) => [name, (await caches.match(`/assets/${name}`))?.headers.get('content-security-policy') ?? ''])),
    files.filter((name) => /\.worker-/u.test(name) && name !== maker[0]),
  );
  // The gate alone goes out, and only with a target in its address. The kept file has none.
  const leaves = others.filter(([name, policy]) => (name.startsWith('gate.worker-') ? !policy.startsWith("default-src 'none'") || policy.includes('connect-src') : !/connect-src 'self'(?:;|$)/u.test(policy)));
  check('no other worker may leave', others.length > 0 && leaves.length === 0, leaves.length === 0 ? `${others.length} workers` : JSON.stringify(leaves));

  const fromMaker = await page.evaluate(
    (path) =>
      new Promise((resolve) => {
        const worker = new Worker(path, { type: 'module' });
        worker.addEventListener('error', (event) => resolve({ error: event.message ?? 'the worker did not start' }));
        worker.addEventListener('message', ({ data }) => resolve(data));
        const { port2 } = new MessageChannel();
        worker.postMessage({ type: 'open', database: 'kenning-policy-check' }, [port2]);
        setTimeout(() => resolve({ error: 'no answer' }), 20_000);
      }),
    `/assets/${maker[0]}`,
  );
  check('the maker starts and reads the store', fromMaker.type === 'run' && fromMaker.run === null, JSON.stringify(fromMaker));
} finally {
  await browser.close();
}
process.exit(failures.length === 0 ? 0 : 1);
