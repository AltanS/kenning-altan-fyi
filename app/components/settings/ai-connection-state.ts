/** Every state of a connection as one sentence and what can be done about it. Pure, so that one table tests them all. */
import type { AiProblem, Connection, ConnectionState } from '#app/lib/ai/model/port';
import { explainLangOf } from '#app/lib/page/app-lang';
import { connectionName, providerName } from './ai-names';

export type RowAction = 'check' | 'test' | 'disconnect' | 'typeKey' | 'signIn' | 'pay' | 'allow' | 'setting';

/** A key of the copy with what stands in it. */
export interface Words {
  key: string;
  values?: { [name: string]: string | number };
}

export interface StateLine {
  words: Words;
  /** Something here needs the learner. The screen shows a sign, never a colour alone. */
  isWarning: boolean;
  /** A second sentence that says how. */
  how?: Words;
  actions: readonly RowAction[];
}

export interface StateContext {
  /** "on Tuesday" */
  checkedOn: (at: number) => string;
  money: (usd: number) => string;
  /** "26 January" */
  day: (iso: string) => string;
}

type Named = Pick<Connection, 'provider' | 'baseUrl' | 'label' | 'place'>;

const calm = (words: Words, actions: readonly RowAction[]): StateLine => ({ words, isWarning: false, actions });
const warning = (words: Words, actions: readonly RowAction[], how?: Words): StateLine => ({ words, isWarning: true, actions, how });

/** Where a key comes back from. */
const again = ({ provider }: Named): RowAction => (provider === 'openrouter' ? 'signIn' : 'typeKey');

type Ready = Extract<ConnectionState, { state: 'ready' }>;

function readyLine(connection: Named, { account, models }: Ready, { money, day }: StateContext): StateLine {
  const actions: RowAction[] = ['test', 'disconnect'];
  // An answer to a question says that it works, and not how many models there are.
  const works: Words = models === 0 ? { key: 'state.ready' } : { key: 'state.works', values: { count: models } };
  if (account === null) return calm(works, actions);
  const { limitUsd, leftUsd, endsAt } = account;
  if (limitUsd === null) return warning({ key: 'state.noLimit' }, [again(connection), ...actions]);
  if (leftUsd === null) return calm(works, actions);
  const values = { left: money(leftUsd), limit: money(limitUsd) };
  if (endsAt === null) return calm({ key: 'state.moneyNoEnd', values }, actions);
  return calm({ key: 'state.money', values: { ...values, day: day(endsAt) } }, actions);
}

function unreachableLine({ place }: Named, name: string): StateLine {
  switch (place) {
    case 'this-computer':
      return warning({ key: 'state.unreachable', values: { name } }, ['setting', 'check', 'disconnect']);
    case 'home-network':
      return warning({ key: 'state.unreachable', values: { name } }, ['check', 'disconnect']);
    case 'device':
    case 'browser':
    case 'address':
    case 'cloud':
      return warning({ key: 'state.noAnswer', values: { name } }, ['check', 'disconnect']);
  }
}

function notSupportedLine({ place }: Named): StateLine {
  if (place === 'this-computer') return warning({ key: 'local.safari' }, ['disconnect']);
  if (place === 'home-network') return warning({ key: 'address.homeBrowser' }, ['disconnect']);
  return warning({ key: 'state.notSupported' }, ['disconnect']);
}

/** Also for the answer to "Check" in a sheet and to "Test". */
export function problemLine(connection: Named, problem: AiProblem): StateLine {
  const name = connectionName(connection);
  switch (problem) {
    case 'not-connected':
    case 'needs-key':
      return warning({ key: 'state.needsKey' }, [again(connection), 'disconnect']);
    case 'key-rejected':
      return warning({ key: 'state.keyRejected', values: { provider: name } }, [again(connection), 'disconnect']);
    case 'no-funds':
      return warning({ key: 'state.noFunds' }, ['pay', 'check', 'disconnect']);
    case 'rate-limited':
    case 'overloaded':
      return warning({ key: 'tutor:problem.busy', values: { name } }, ['check', 'disconnect']);
    case 'model-not-found':
      return warning({ key: 'tutor:problem.gone', values: { provider: name } }, ['check', 'disconnect']);
    case 'offline':
      return calm({ key: 'state.offline' }, ['check', 'disconnect']);
    case 'unreachable':
      return unreachableLine(connection, name);
    case 'permission-needed':
      return warning({ key: 'state.permissionNeeded', values: { name } }, ['allow', 'disconnect']);
    case 'permission-denied':
      return warning({ key: 'state.permissionDenied' }, ['check', 'disconnect'], { key: 'state.permissionHow' });
    case 'opaque':
      return warning({ key: 'state.opaque', values: { provider: name } }, ['check', 'disconnect']);
    case 'not-supported':
      return notSupportedLine(connection);
    case 'other-tab':
      return warning({ key: 'explain:otherTab' }, ['check', 'disconnect']);
    case 'no-language':
      return warning({ key: 'state.noLanguage' }, ['disconnect']);
    case 'refused':
    case 'cut-off':
    case 'unreadable':
    case 'too-long':
    case 'not-installed':
    case 'device-failed':
    case 'stopped':
    case 'failed':
      return warning({ key: 'state.failed' }, ['check', 'disconnect']);
  }
}

export function stateLine(connection: Named & { status: ConnectionState }, context: StateContext): StateLine {
  const { status } = connection;
  switch (status.state) {
    case 'unchecked': {
      const { since } = status;
      const words = since === null ? { key: 'state.notChecked' } : { key: 'state.unchecked', values: { day: context.checkedOn(since) } };
      return calm(words, ['check', 'disconnect']);
    }
    case 'checking':
      return calm({ key: 'state.checking' }, []);
    case 'ready':
      return readyLine(connection, status, context);
    case 'needs-key':
      return problemLine(connection, 'needs-key');
    case 'problem':
      return problemLine(connection, status.problem);
  }
}

/** Where the learner makes a key and sets a limit. */
export const PROVIDER_HOSTS = {
  openrouter: 'openrouter.ai',
  anthropic: 'platform.claude.com',
  openai: 'platform.openai.com',
  google: 'aistudio.google.com',
  mistral: 'console.mistral.ai',
} as const;

export type KeyProvider = keyof typeof PROVIDER_HOSTS;

/** Where the learner puts in money. */
export const PAY_ADDRESSES = {
  openrouter: 'https://openrouter.ai/credits',
  anthropic: 'https://platform.claude.com',
  openai: 'https://platform.openai.com',
  google: 'https://aistudio.google.com',
  mistral: 'https://console.mistral.ai',
} as const satisfies Record<KeyProvider, string>;

/** The two that we suggest first. A browser reaches both by itself, so neither needs an account at Kenning. */
export type PrimaryProvider = Extract<KeyProvider, 'openrouter' | 'mistral'>;

/**
 * Which of the two stands first. Mistral runs its models in the EU, and a reader of German is more likely to look for
 * that. The language of the app says nothing about where somebody lives, so this is an order and no promise.
 */
export function primaryCloudProviders(uiLanguage: string): readonly PrimaryProvider[] {
  return explainLangOf(uiLanguage) === 'de' ? ['mistral', 'openrouter'] : ['openrouter', 'mistral'];
}

export function isPrimaryCloud({ provider }: Pick<Connection, 'provider'>): boolean {
  return provider === 'openrouter' || provider === 'mistral';
}

/** As the list of the key form shows them. */
export const KEY_PROVIDERS: readonly KeyProvider[] = ['mistral', 'openrouter', 'anthropic', 'openai', 'google'];

export function keyProvider(connection: Pick<Connection, 'provider'>): KeyProvider | null {
  return KEY_PROVIDERS.find((provider) => provider === connection.provider) ?? null;
}

export const keyProviderNames = KEY_PROVIDERS.map((provider) => ({ value: provider, label: providerName(provider) }));
