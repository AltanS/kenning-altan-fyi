/**
 * The text of "Copy result", for a bug report. English and plain, the same on
 * every device. It takes only the facts listed here: no typed text, no voice
 * name, no device name and no address, so nothing in it names the reader.
 */
import type { Capability, EngineOffer, TranslationEngineId } from '#app/lib/ai/contracts';
import { pairKey, type Lang } from '#app/lib/lang';
import type { PairChoice } from './choice';
import type { Direction } from './pairs';
import type { TestFailure } from './test-run';

export interface BrowserName {
  userAgent: string;
  platform: string;
  brands: readonly { brand: string; version: string }[];
}

export interface ReportFacts {
  build: string;
  browser: BrowserName;
  capability: Capability | null;
  usedBytes: number | null;
  packBytes: number | null;
  persisted: boolean | null;
  voiceCounts: readonly { lang: Lang; count: number }[];
  pairs: readonly (Direction & PairChoice)[];
  test: (Direction & { readyMs: number | null; times: readonly number[]; engines: readonly TranslationEngineId[]; failure: TestFailure | null; browserRefused: boolean; offer: EngineOffer | null }) | null;
}

/** Name and major version only. The whole user agent says more than a bug needs. */
export function browserLabel({ userAgent, brands }: BrowserName): string {
  // Chromium adds a made-up "Not A Brand" on purpose.
  const real = brands.filter(({ brand }) => !/not.{0,3}brand/iu.test(brand));
  const named = real.find(({ brand }) => brand !== 'Chromium') ?? real[0];
  if (named !== undefined) return `${named.brand} ${named.version}`;
  const firefox = /Firefox\/(\d+)/u.exec(userAgent);
  if (firefox !== null) return `Firefox ${firefox[1]}`;
  const safari = /Version\/(\d+).*Safari/u.exec(userAgent);
  return safari === null ? 'unknown' : `Safari ${safari[1]}`;
}

const megabytes = (bytes: number | null): string => (bytes === null ? 'unknown' : `${Math.round(bytes / 1_000_000)} MB`);
const yesNo = (value: boolean | null): string => {
  if (value === null) return 'unknown';
  return value ? 'yes' : 'no';
};

function deviceLines(capability: Capability | null): string[] {
  if (capability === null) return ['device: not read'];
  const { tier, reason, mobile, cores, memoryGB, webgpu, isolated, browserTranslator, freeBytes } = capability;
  const runs = tier === 'c' || tier === 'd';
  return [
    `kind: ${mobile ? 'phone or tablet' : 'computer'}, ${cores} cores, memory ${memoryGB === null ? 'unknown' : `${memoryGB} GB`}`,
    `webgpu: ${yesNo(webgpu)}, isolated: ${yesNo(isolated)}, browser translator: ${yesNo(browserTranslator)}`,
    `language model: ${runs ? 'can run' : 'cannot run'} (${reason})`,
    `storage free: ${megabytes(freeBytes)}`,
  ];
}

function testLines(test: ReportFacts['test']): string[] {
  if (test === null) return ['test: not run'];
  const lines = [
    `test ${pairKey(test.from, test.to)}: engine ${[...new Set(test.engines)].join(', ') || 'none'}, first answer after ${test.readyMs === null ? 'never' : `${Math.round(test.readyMs)} ms`}`,
    `sentence ms: ${test.times.map((ms) => Math.round(ms)).join(' ') || 'none'}`,
  ];
  if (test.browserRefused) lines.push('browser translator: asked for another tap and was skipped');
  if (test.offer !== null) lines.push(`offered: ${test.offer.engine}, needs a ${test.offer.needs}`);
  if (test.failure !== null) lines.push(`test failed: ${test.failure}`);
  return lines;
}

export function reportText(facts: ReportFacts): string {
  return [
    'Kenning device check',
    `build: ${facts.build}`,
    `browser: ${browserLabel(facts.browser)} on ${facts.browser.platform || 'unknown'}`,
    ...deviceLines(facts.capability),
    `storage used: ${megabytes(facts.usedBytes)}, packs: ${megabytes(facts.packBytes)}, permanent: ${yesNo(facts.persisted)}`,
    `local voices: ${facts.voiceCounts.map(({ lang, count }) => `${lang} ${count}`).join(', ') || 'not read'}`,
    'pairs:',
    ...facts.pairs.map((pair) => `  ${pairKey(pair.from, pair.to)}: ${pair.translator ?? 'none'} (${pair.reason}), pack ${pair.pack}`),
    ...testLines(facts.test),
  ].join('\n');
}
