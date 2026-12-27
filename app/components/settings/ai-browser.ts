/** What this browser can do for the AI section. It asks nothing of any server and starts no download. */
import type { BrowserModel } from '#app/lib/ai/model/adapters/browser';
import { browserFacts } from '#app/lib/ai/model/no-answer';
import { dialectOf } from '#app/lib/ai/model/port';
import type { BrowserLoad } from '#app/components/model/browser-download';
import type { Lang } from '#app/lib/lang';

export interface AiBrowser {
  /** false in Safari and in every browser on an iPhone or iPad: no page there reaches a program on the same computer. */
  reachesThisComputer: boolean;
  /** Whether a page may use plain http in the home network. Chrome and Edge only. */
  reachesHomeNetwork: boolean;
  /** Our languages that the model of the browser knows, also before it is downloaded. Empty: it brings none. */
  langs: readonly Lang[];
}

export function isSafari(userAgent: string): boolean {
  return /AppleWebKit/u.test(userAgent) && !/Chrome|Chromium|Edg\//u.test(userAgent);
}

/** Asked one by one, because an older browser knows fewer languages than the ones that were tried. */
async function langsOf({ status }: Pick<BrowserModel, 'status'>): Promise<Lang[]> {
  const tried = dialectOf('browser').langs ?? [];
  const known = await Promise.all(tried.map(async (lang) => ((await status([lang])).state === 'unavailable' ? [] : [lang])));
  return known.flat();
}

export async function readAiBrowser(browserModel: Pick<BrowserModel, 'status'>): Promise<AiBrowser> {
  return {
    reachesThisComputer: !isSafari(navigator.userAgent),
    reachesHomeNetwork: browserFacts.canReachPlainHttp(),
    langs: await langsOf(browserModel),
  };
}

export type BrowserState = { kind: 'here' } | { kind: 'loading'; progress: number } | { kind: 'offer'; hasFailed: boolean };

/** What the row of the browser shows. isHere: it is in the list of connections, so it can answer now. */
export function browserState({ isHere, load }: { isHere: boolean; load: BrowserLoad | null }): BrowserState {
  if (load?.state === 'loading') return { kind: 'loading', progress: load.progress };
  return isHere ? { kind: 'here' } : { kind: 'offer', hasFailed: load !== null };
}
