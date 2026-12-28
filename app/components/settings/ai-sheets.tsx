/** The one sheet of the AI section and of a screen without a tutor. Each step is a part of its own. */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import type { ConnectionView } from '#app/lib/ai/model/port';
import { reportError } from '#app/lib/report-error';
import { AddAddress } from './ai-add-address';
import { AddKey } from './ai-add-key';
import { AddLocal } from './ai-add-local';
import { AddWays } from './ai-add';
import { firstModelsOf, leaveForSignIn, setFirstRoles, type Connected } from './ai-connect';
import type { ConnectionSteps } from './ai-connection-row';
import { FirstWays } from './ai-first';
import { firstWays } from './ai-first-ways';
import { AiSheet } from './ai-parts';
import { placeChoices } from './ai-places';
import { ROLE_COPY } from './ai-role-row';
import { RoleSheet } from './ai-role-sheet';
import type { AiServices } from './ai-services';
import type { AiDevice } from './use-ai-device';
import { useModelInfos, type AiState, type ModelLists } from './use-ai-state';
import { useSave, type AiValues } from './use-ai-values';
import { isForTutor, MISTRAL_KEY, roleFor, stepAgain, type AiStep, type Steps } from './use-steps';
import { modelKey } from './ai-models';

const TITLES = {
  first: 'first.title',
  ways: 'add.title',
  key: 'key.title',
  local: 'add.local',
  address: 'add.address',
} as const satisfies Record<Exclude<AiStep['at'], 'role'>, string>;

export function titleOf(step: AiStep): string {
  return step.at === 'role' ? ROLE_COPY[step.role].pick : TITLES[step.at];
}

/** Everything that the parts of the section read. */
export interface AiView {
  ai: AiServices;
  state: AiState;
  device: AiDevice;
  values: AiValues;
  lists: ModelLists;
}

interface SignIn {
  isLeaving: boolean;
  signIn: () => Promise<void>;
}

/** The way to OpenRouter. The page is left, so nothing after it runs. */
export function useSignIn({ ai, stay, forTutor }: { ai: AiServices; stay: boolean; forTutor: boolean }): SignIn {
  const { t } = useTranslation('ai');
  const [isLeaving, setIsLeaving] = useState(false);

  // With "Back" the browser shows this page as it was left, with the button still busy.
  useEffect(() => {
    const onShow = (): void => setIsLeaving(false);
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  async function signIn(): Promise<void> {
    if (!navigator.onLine) return void toast.error(t('signIn.offline'));
    setIsLeaving(true);
    try {
      await leaveForSignIn(ai, { stay, isForTutor: forTutor });
    } catch (cause) {
      reportError(cause, { operation: 'start-sign-in' });
      toast.error(t('signIn.failed'));
      setIsLeaving(false);
    }
  }

  return { isLeaving, signIn };
}

export interface AiSheetsProps extends AiView {
  steps: Steps;
  /** The question of the learner stands behind the sheet. */
  hasQuestion: boolean;
  onDisconnect: (connection: ConnectionView) => void;
}

export function AiSheets({ steps, ...view }: AiSheetsProps) {
  const { t } = useTranslation('ai');
  const { step, isOpen, close, stack } = steps;
  return (
    <AiSheet isOpen={isOpen && step !== null} onClose={close} title={step === null ? '' : t(titleOf(step))} step={stack.map(({ at }) => at).join(' ')}>
      {step !== null && <StepBody {...view} steps={steps} step={step} />}
    </AiSheet>
  );
}

function StepBody({ step, steps, hasQuestion, onDisconnect, ...view }: AiSheetsProps & { step: AiStep }) {
  const { ai, device, values, lists } = view;
  const { connections } = ai;
  const { stay } = values;
  const { stack, push, back, close } = steps;
  const save = useSave();
  const forTutor = isForTutor(stack);
  const { isLeaving, signIn } = useSignIn({ ai, stay, forTutor });

  const actions: ConnectionSteps = {
    onSignIn: signIn,
    onTypeKey: (connection) => push(stepAgain(connection)),
    onSetting: (connection) => push({ at: 'local', again: connection }),
    onDisconnect,
  };

  async function goOn(connected: Connected): Promise<void> {
    const { connection, check } = connected;
    lists.keep(connection.id, check);
    // It was only repaired. Its roles are what they were.
    const [begin] = stack;
    if (begin !== undefined && 'again' in begin && begin.again !== null) return close();
    const models = firstModelsOf(connected);
    if (models !== null) await setFirstRoles(connections, { connectionId: connection.id, isForTutor: forTutor, models });
    const roles = await connections.roles();
    const role = roleFor(stack, roles);
    if (role === null || (stack.length > 0 && roles[role]?.connectionId === connection.id)) return close();
    steps.open({ at: 'role', role, fresh: connection.id });
  }
  const onConnected = (connected: Connected): void => void save(() => goOn(connected));

  switch (step.at) {
    case 'first':
      return <FirstStep {...view} hasQuestion={hasQuestion} steps={steps} isLeaving={isLeaving} signIn={signIn} />;
    case 'role':
      return <RoleSheet {...view} role={step.role} fresh={step.fresh} steps={actions} onAdd={() => push({ at: 'ways' })} onDone={close} />;
    case 'ways':
      return (
        <AddWays
          isPhone={device.isPhone}
          isLeaving={isLeaving}
          onSignIn={() => void signIn()}
          onMistral={() => push(MISTRAL_KEY)}
          onOpen={(at) => push({ at, again: null })}
          onBack={back}
        />
      );
    case 'key':
      return (
        <AddKey
          connections={connections}
          stay={stay}
          again={step.again}
          initialProvider={step.initialProvider}
          onBack={back}
          onConnected={onConnected}
        />
      );
    case 'local':
      return (
        <AddLocal
          connections={connections}
          stay={stay}
          origin={ai.here().origin}
          canReach={device.browser.reachesThisComputer}
          again={step.again}
          onBack={back}
          onConnected={onConnected}
        />
      );
    case 'address':
      return <AddAddress connections={connections} stay={stay} browser={device.browser} again={step.again} onBack={back} onConnected={onConnected} />;
  }
}

type FirstStepProps = AiView & Pick<AiSheetsProps, 'hasQuestion' | 'steps'> & { isLeaving: boolean; signIn: () => Promise<void> };

function FirstStep({ ai, state, device, values, hasQuestion, steps, isLeaving, signIn }: FirstStepProps) {
  const save = useSave();
  const ways = firstWays(state, device);
  const have = ways.find((way) => way.kind === 'have');
  const infos = useModelInfos(ai.info, have === undefined ? [] : [have.ref]);
  const { close, push } = steps;
  const hasPlace = placeChoices({ connections: state.connections, rows: device.rows, hasBrowserModel: device.browser.langs.length > 0 }).length > 0;
  return (
    <FirstWays
      ways={ways}
      haveInfo={have === undefined ? null : (infos.get(modelKey(have.ref.connectionId, have.ref.model)) ?? null)}
      lang={values.lang}
      infoOf={ai.infoOf}
      isLeaving={isLeaving}
      hasQuestion={hasQuestion}
      onUse={(ref) =>
        void save(async () => {
          await ai.connections.setRole('tutor', ref);
          close();
        })
      }
      onDownload={({ packId }) => {
        void ai.download.start(packId);
        close();
      }}
      onSignIn={() => void signIn()}
      onMistral={() => push(MISTRAL_KEY)}
      onOwn={() => push(hasPlace ? { at: 'role', role: 'tutor', fresh: null } : { at: 'ways' })}
      onClose={close}
    />
  );
}
