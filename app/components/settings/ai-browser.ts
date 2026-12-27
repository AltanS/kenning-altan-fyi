/** What this browser can do for the AI section. It asks nothing of any server and starts no download. */
import { browserFacts } from '#app/lib/ai/model/no-answer';

export interface AiBrowser {
  /** false in Safari and in every browser on an iPhone or iPad: no page there reaches a program on the same computer. */
  reachesThisComputer: boolean;
  /** Whether a page may use plain http in the home network. Chrome and Edge only. */
  reachesHomeNetwork: boolean;
  /** The browser brings a small model, and it is on the disk already. */
  hasModel: boolean;
}

/** The part of the Prompt API that is read here. */
interface PromptApi {
  availability: (options: { expectedInputs: { type: 'text'; languages: string[] }[] }) => Promise<string>;
}

interface Scope {
  navigator: Pick<Navigator, 'userAgent'>;
  LanguageModel?: PromptApi;
}

export function isSafari(userAgent: string): boolean {
  return /AppleWebKit/u.test(userAgent) && !/Chrome|Chromium|Edg\//u.test(userAgent);
}

/** 'downloadable' is no: the browser would fetch many gigabytes of its own, and nobody has asked for them. */
async function hasOwnModel({ LanguageModel: api }: Scope): Promise<boolean> {
  if (api === undefined) return false;
  try {
    return (await api.availability({ expectedInputs: [{ type: 'text', languages: ['en'] }] })) === 'available';
  } catch {
    // A browser that has the name and refuses the question has no model for us.
    return false;
  }
}

export async function readAiBrowser(scope: Scope = globalThis): Promise<AiBrowser> {
  return {
    reachesThisComputer: !isSafari(scope.navigator.userAgent),
    reachesHomeNetwork: browserFacts.canReachPlainHttp(),
    hasModel: await hasOwnModel(scope),
  };
}
