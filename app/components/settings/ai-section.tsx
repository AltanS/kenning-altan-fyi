/** Settings, section "AI": who does what, the connections, and what one course may cost. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';

import { ROLES } from '#app/components/model/device-files';
import { useMoney } from '#app/components/own-course/use-format';
import { Button } from '#app/components/ui/button';
import type { ConnectionView, ModelInfo, Role } from '#app/lib/ai/model/port';
import { LIMITS_USD } from '#app/lib/own-course/model-choice';
import { useStore } from '#app/lib/store/use-live';
import { BrowserRow, useBrowserLoad } from './ai-browser-row';
import { ConnectionRow, type ConnectionSteps } from './ai-connection-row';
import { DeviceRows } from './ai-device-rows';
import { DisconnectDialog } from './ai-disconnect-dialog';
import { modelKey, modelOptions } from './ai-models';
import { elsewhere } from './ai-places';
import { RoleRow } from './ai-role-row';
import type { AiServices } from './ai-services';
import { AiSheets, useSignIn, type AiView } from './ai-sheets';
import { SelectRow, SettingsGroup, SettingsSection, SwitchRow } from './row';
import { useAiDevice, type AiDevice } from './use-ai-device';
import { useAiState, useModelInfos, useModelLists, type AiState } from './use-ai-state';
import { useAiText } from './use-ai-text';
import { useAiValues, useSave } from './use-ai-values';
import { stepAgain, useSteps, type Steps } from './use-steps';

export function AiSection({ ai }: { ai: AiServices | null }) {
  const { t } = useTranslation('ai');
  return (
    <SettingsSection id="ai" title={t('title')} className="lg:col-span-2">
      {ai !== null && <Loaded ai={ai} />}
    </SettingsSection>
  );
}

function Loaded({ ai }: { ai: AiServices }) {
  const state = useAiState(ai.connections);
  const device = useAiDevice(ai);
  const values = useAiValues();
  const lists = useModelLists(ai.connections);
  if (state === null || device === null || values === null) return null;
  return <Body ai={ai} state={state} device={device} values={values} lists={lists} />;
}

/**
 * The learner has made no connection, has no file and uses nothing: then the section is one paragraph and one button.
 * The browser can stand in the list without any of that.
 */
export function isNothingHere({ state, device }: { state: AiState; device: Pick<AiDevice, 'rows'> }): boolean {
  const isUnused = ROLES.every((role) => state.roles[role] === null);
  return isUnused && elsewhere(state.connections).length === 0 && device.rows.every(({ kind }) => kind === 'offer');
}

function Body(view: AiView) {
  const steps = useSteps();
  const save = useSave();
  const [leaving, setLeaving] = useState<ConnectionView | null>(null);
  const { connections } = view.ai;
  // A model on its way has its bar in the list, also when nothing else is there yet.
  const load = useBrowserLoad(view.ai);
  return (
    <>
      {isNothingHere(view) && load === null ? <Nothing {...view} steps={steps} /> : <Something {...view} steps={steps} onDisconnect={setLeaving} />}
      <AiSheets {...view} steps={steps} hasQuestion={false} onDisconnect={setLeaving} />
      <DisconnectDialog
        connection={leaving}
        roles={view.state.roles}
        onClose={() => setLeaving(null)}
        onDisconnect={(id) => {
          setLeaving(null);
          void save(() => connections.remove(id));
        }}
      />
    </>
  );
}

function Nothing({ ai, device, steps }: AiView & { steps: Steps }) {
  const { t } = useTranslation('ai');
  // The sheet offers a computer its file. A phone gets one only as a try, and that stands here.
  const tries = device.rows.filter((row) => row.kind === 'offer' && row.offer === 'try-phone');
  return (
    <SettingsGroup>
      <div className="py-4">
        <p className="max-w-[60ch] text-sm">{t('none')}</p>
        <Button type="button" className="mt-4 h-11 px-4" onClick={() => steps.open({ at: 'first' })}>
          {t('noneAction')}
        </Button>
      </div>
      {tries.length > 0 && (
        <ul>
          <DeviceRows ai={ai} device={{ ...device, rows: tries }} />
        </ul>
      )}
    </SettingsGroup>
  );
}

function Something({ steps, onDisconnect, ...view }: AiView & { steps: Steps; onDisconnect: (connection: ConnectionView) => void }) {
  const { ai, state, device, values, lists } = view;
  const { t } = useTranslation('ai');
  const { kv } = useStore();
  const save = useSave();
  const money = useMoney();
  const { signIn } = useSignIn({ ai, stay: values.stay, forTutor: false });
  const browser = state.connections.find(({ provider }) => provider === 'browser');
  const hasBrowser = browser !== undefined || device.browser.langs.length > 0;
  const connected = elsewhere(state.connections);
  const { limitUsd, stay } = values;
  const limits = LIMITS_USD.some((limit) => limit === limitUsd) ? LIMITS_USD : [...LIMITS_USD, limitUsd].toSorted((a, b) => a - b);

  const actions: ConnectionSteps = {
    onSignIn: signIn,
    onTypeKey: (connection) => steps.open(stepAgain(connection)),
    onSetting: (connection) => steps.open({ at: 'local', again: connection }),
    onDisconnect,
  };

  return (
    <>
      <SettingsGroup title={t('groups.roles')}>
        <RoleRows {...view} onOpen={(role) => steps.open({ at: 'role', role, fresh: null })} />
      </SettingsGroup>
      {(device.rows.length > 0 || hasBrowser) && (
        <SettingsGroup title={t('groups.device')} hint={t('groups.deviceHint')}>
          <ul>
            <DeviceRows ai={ai} device={device} />
            {hasBrowser && <BrowserRow ai={ai} device={device} values={values} isHere={browser !== undefined} />}
          </ul>
        </SettingsGroup>
      )}
      <SettingsGroup title={t('connections.title')} hint={t('groups.connectionsHint')}>
        {connected.length > 0 && (
          <ul>
            {connected.map((connection) => (
              <ConnectionRow
                key={connection.id}
                connections={ai.connections}
                lists={lists}
                connection={connection}
                testModel={testModel(view, connection)}
                steps={actions}
              />
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          {connected.length === 0 && <p className="grow text-sm text-muted-foreground">{t('groups.connectionsNone')}</p>}
          <Button type="button" variant="outline" className="h-11 px-4" onClick={() => steps.open({ at: 'ways' })}>
            <Plus aria-hidden="true" />
            {t('connections.add')}
          </Button>
        </div>
      </SettingsGroup>
      <SettingsGroup title={t('groups.costs')}>
        <SelectRow
          label={t('limit')}
          hint={t('limitHint')}
          value={String(limitUsd)}
          options={limits.map((limit) => ({ value: String(limit), label: money(limit) }))}
          onChange={(limit) => void save(() => kv.set('aiCourseLimitUsd', Number(limit)))}
        />
        <SwitchRow label={t('stay')} hint={t('stayHint')} checked={stay} onChange={(next) => void save(() => ai.connections.setStay(next))} />
      </SettingsGroup>
    </>
  );
}

function RoleRows({ ai, state, values, onOpen }: AiView & { onOpen: (role: Role) => void }) {
  const text = useAiText();
  const { connections, roles } = state;
  const infos = useModelInfos(
    ai.info,
    ROLES.flatMap((role) => roles[role] ?? []),
  );
  return ROLES.map((role) => {
    const ref = roles[role];
    const connection = connections.find(({ id }) => id === ref?.connectionId);
    if (ref === null || connection === undefined) return <RoleRow key={role} role={role} model={null} line={null} onOpen={() => onOpen(role)} />;
    const { connectionId, model } = ref;
    const { place } = connection;
    const info = infos.get(modelKey(connectionId, model)) ?? null;
    const price = (known: Pick<ModelInfo, 'price' | 'priceFrom'>): string => text.price(role, { model: known, connection });
    const course = info === null ? null : price(info);
    const tested = text.tested({ model, place, cls: values.classOf(connectionId, model), lang: values.lang, infoOf: ai.infoOf });
    return (
      <RoleRow key={role} role={role} model={text.placed({ ref, connection, info })} line={role === 'tutor' ? tested : course} onOpen={() => onOpen(role)} />
    );
  });
}

/** A test asks a model that the learner uses, else one that we know. */
function testModel({ ai, state, values, lists }: AiView, { id, place }: ConnectionView): string | null {
  const used = ROLES.map((role) => state.roles[role]).find((ref) => ref?.connectionId === id);
  if (used !== undefined && used !== null) return used.model;
  const options = modelOptions({ role: 'fast', place, models: lists.of(id) ?? [], lang: values.lang, infoOf: ai.infoOf });
  return options[0]?.model.id ?? null;
}
