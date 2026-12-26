/**
 * In a real Chrome, against a running production build: the page cannot reach openrouter.ai, the maker can.
 * The maker is asked to check a made-up key: "key-ended" is the answer of openrouter.ai, "network" means blocked.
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
  check('the kept copy of the maker has its policy', kept?.includes('connect-src https://openrouter.ai') === true, kept);
  const others = await page.evaluate(
    async (paths) => Promise.all(paths.map(async (path) => (await caches.match(path))?.headers.get('content-security-policy') ?? '')),
    files.filter((name) => /\.worker-/u.test(name) && name !== maker[0]).map((name) => `/assets/${name}`),
  );
  check('no other worker may leave', others.length > 0 && others.every((policy) => policy.includes("connect-src 'self'") && !policy.includes('openrouter')), `${others.length} workers`);

  const fromMaker = await page.evaluate(
    (path) =>
      new Promise((resolve) => {
        const worker = new Worker(path, { type: 'module' });
        worker.addEventListener('error', (event) => resolve({ error: event.message ?? 'the worker did not start' }));
        worker.addEventListener('message', ({ data }) => {
          if (data.type === 'account' && data.problem !== null) resolve(data);
        });
        worker.postMessage({ type: 'open', database: 'kenning-policy-check' }, []);
        worker.postMessage({ type: 'paste-key', key: 'sk-or-v1-not-a-key', stay: false }, []);
        setTimeout(() => resolve({ error: 'no answer' }), 20_000);
      }),
    `/assets/${maker[0]}`,
  );
  check('the maker goes out', fromMaker.problem === 'key-ended', JSON.stringify(fromMaker));
} finally {
  await browser.close();
}
process.exit(failures.length === 0 ? 0 : 1);
