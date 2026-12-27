/** One connection: a name, one sentence, and what can be done about it. */
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { QuietButton } from '#app/components/model/quiet-button';
import type { AiProblem, Connections, ConnectionView, ModelRef } from '#app/lib/ai/model/port';
import { reportError } from '#app/lib/report-error';
import { keyProvider, PAY_ADDRESSES, problemLine, stateLine, type RowAction } from './ai-connection-state';
import { connectionName } from './ai-names';
import { Done, Warn } from './ai-parts';
import { useAiText } from './use-ai-text';
import type { ModelLists } from './use-ai-state';

export interface RowViewProps {
  name: string;
  state: string;
  isWarning?: boolean;
  /** Under the sentence. */
  more?: ReactNode;
  /** The buttons. false: there is nothing to do. */
  children?: ReactNode;
}

export function RowView({ name, state, isWarning = false, more, children }: RowViewProps) {
  return (
    <li className="border-b py-3 last:border-b-0">
      <div className="wrap-anywhere">{name}</div>
      <div className="mt-0.5 text-sm">{isWarning ? <Warn>{state}</Warn> : <p className="text-muted-foreground">{state}</p>}</div>
      {more}
      {children !== undefined && children !== false && <div className="flex flex-wrap items-center gap-x-5">{children}</div>}
    </li>
  );
}

/** What one test has shown. */
export type TestOutcome = { kind: 'ok'; seconds: number | null } | { kind: 'no-course' } | { kind: 'problem'; problem: AiProblem };

const ACTION_KEYS = {
  check: 'action.check',
  test: 'action.test',
  disconnect: 'action.disconnect',
  typeKey: 'action.typeKey',
  signIn: 'action.signIn',
  pay: 'action.pay',
  allow: 'action.allow',
  setting: 'action.setting',
} as const satisfies Record<RowAction, string>;

interface StateButtonsProps {
  connection: ConnectionView;
  actions: readonly RowAction[];
  /** The action that runs. */
  busy: RowAction | null;
  onAct: (action: RowAction) => void;
}

export interface ConnectionRowViewProps extends Omit<StateButtonsProps, 'actions'> {
  modelCount: number | null;
  /** When a test of a model here ran last. */
  testedAt: number | null;
  outcome: TestOutcome | null;
}

function TestLine({ connection, outcome }: Pick<ConnectionRowViewProps, 'connection' | 'outcome'>) {
  const { t, i18n } = useTranslation('ai');
  const text = useAiText();
  if (outcome === null) {
    // Beside an amount of money the cost of a test says nothing new.
    const hasMoney = connection.status.state === 'ready' && connection.status.account !== null;
    return hasMoney ? null : <p className="mt-1 text-xs text-muted-foreground">{t('test.hint')}</p>;
  }
  if (outcome.kind === 'no-course') return <output className="mt-1 block text-sm">{t('test.noCourse')}</output>;
  if (outcome.kind === 'problem') {
    return (
      <div className="mt-1">
        <Warn isAlert>{text.words(problemLine(connection, outcome.problem).words)}</Warn>
      </div>
    );
  }
  if (outcome.seconds === null) return <Done className="mt-1">{t('state.ready')}</Done>;
  const seconds = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(outcome.seconds);
  return <Done className="mt-1">{t('test.ok', { seconds })}</Done>;
}

/** What can be done about the state of a connection. */
export function StateButtons({ connection, actions, busy, onAct }: StateButtonsProps) {
  const { t } = useTranslation('ai');
  const provider = keyProvider(connection);
  return actions.map((action) => {
    if (action !== 'pay') {
      return (
        <QuietButton key={action} disabled={busy !== null && busy !== action} pending={busy === action} onClick={() => onAct(action)}>
          {t(ACTION_KEYS[action])}
        </QuietButton>
      );
    }
    if (provider === null) return null;
    return (
      <QuietButton key={action} asChild>
        <a href={PAY_ADDRESSES[provider]} target="_blank" rel="noreferrer">
          {t(ACTION_KEYS[action], { provider: connectionName(connection) })}
        </a>
      </QuietButton>
    );
  });
}

export function ConnectionRowView({ connection, modelCount, testedAt, outcome, busy, onAct }: ConnectionRowViewProps) {
  const text = useAiText();
  const line = stateLine(connection, { ...text.state, modelCount, checkedOn: text.checkedOn(testedAt) });
  return (
    <RowView
      name={text.connection(connection)}
      state={text.words(line.words)}
      isWarning={line.isWarning}
      more={
        <>
          {line.how !== undefined && <p className="mt-1 pl-6 text-sm text-muted-foreground">{text.words(line.how)}</p>}
          {line.actions.includes('test') && <TestLine connection={connection} outcome={outcome} />}
        </>
      }
    >
      {line.actions.length > 0 && <StateButtons connection={connection} actions={line.actions} busy={busy} onAct={onAct} />}
    </RowView>
  );
}

/** What a screen does with the actions that lead away from the row. */
export interface ConnectionSteps {
  onSignIn: () => Promise<void>;
  onTypeKey: (connection: ConnectionView) => void;
  onSetting: (connection: ConnectionView) => void;
  onDisconnect: (connection: ConnectionView) => void;
}

interface ActsInput {
  connections: Connections;
  lists: ModelLists;
  connection: ConnectionView;
  /** The model that a test asks. null: none is known here yet. */
  testModel: string | null;
  steps: ConnectionSteps;
}

interface Acts {
  busy: RowAction | null;
  outcome: TestOutcome | null;
  act: (action: RowAction) => void;
}

export function useConnectionActs({ connections, lists, connection, testModel, steps }: ActsInput): Acts {
  const { t } = useTranslation('ai');
  const [busy, setBusy] = useState<RowAction | null>(null);
  const [outcome, setOutcome] = useState<TestOutcome | null>(null);
  const { id } = connection;

  async function test(): Promise<void> {
    setOutcome(null);
    const model = testModel ?? (await firstModel());
    if (model === null) return setOutcome({ kind: 'problem', problem: 'model-not-found' });
    setOutcome(await runTest(connections, { connectionId: id, model }));
  }

  async function firstModel(): Promise<string | null> {
    const check = await lists.check(id);
    return check.ok ? (check.models[0]?.id ?? null) : null;
  }

  async function allow(): Promise<void> {
    // The check says what the browser has answered, so the row has one place for it.
    await connections.askPermission(id);
    await lists.check(id);
  }

  async function run(action: RowAction, work: () => Promise<void>): Promise<void> {
    setBusy(action);
    try {
      await work();
    } catch (cause) {
      reportError(cause, { operation: 'connection-' + action });
      toast.error(t('state.failed'));
    }
    setBusy(null);
  }

  function act(action: RowAction): void {
    switch (action) {
      case 'check':
        return void run(action, async () => void (await lists.check(id)));
      case 'test':
        return void run(action, test);
      case 'allow':
        return void run(action, allow);
      case 'signIn':
        return void run(action, steps.onSignIn);
      case 'typeKey':
        return steps.onTypeKey(connection);
      case 'setting':
        return steps.onSetting(connection);
      case 'disconnect':
        return steps.onDisconnect(connection);
      case 'pay':
        return;
    }
  }

  return { busy, outcome, act };
}

export function ConnectionRow({ testedAt, ...input }: ActsInput & { testedAt: number | null }) {
  const { connection, lists } = input;
  const { busy, outcome, act } = useConnectionActs(input);
  const modelCount = lists.of(connection.id)?.length ?? null;
  return <ConnectionRowView connection={connection} modelCount={modelCount} testedAt={testedAt} outcome={outcome} busy={busy} onAct={act} />;
}

/** One small question to one model. A model that cannot hold a form still answers a learner. */
export async function runTest(connections: Pick<Connections, 'test'>, ref: ModelRef): Promise<TestOutcome> {
  const { problem, schema, firstMs } = await connections.test(ref);
  if (problem !== null) return { kind: 'problem', problem };
  if (schema === null || schema === 'none') return { kind: 'no-course' };
  return { kind: 'ok', seconds: firstMs === null ? null : firstMs / 1000 };
}
