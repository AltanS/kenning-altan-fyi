/** The sheet of a role: first the place, then the model. */
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';

import { deviceConnection } from '#app/components/model/device-files';
import { TextButton } from '#app/components/practice/ui/text-link';
import { modelName } from '#app/lib/ai/model/names';
import type { Connection, ConnectionView, Role } from '#app/lib/ai/model/port';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';
import { keepChosenFile, keepClass } from './ai-connect';
import { browserState } from './ai-browser';
import { BrowserGet, BrowserLacks, useBrowserLoad } from './ai-browser-row';
import { StateButtons, useConnectionActs, type ConnectionSteps } from './ai-connection-row';
import { stateLine } from './ai-connection-state';
import { ModelList, PickHead, TypedModel, isKnownId } from './ai-model-list';
import { mayBeCapable, modelKey, modelOptions, type ListedModel, type ModelOption } from './ai-models';
import { Done, RadioRow, Warn, WideButton } from './ai-parts';
import { courseHint, firstChoice, placeChoices, type PlaceChoice } from './ai-places';
import type { AiServices } from './ai-services';
import { SwitchRow } from './row';
import type { AiDevice } from './use-ai-device';
import type { AiState, ModelLists } from './use-ai-state';
import { useAiText } from './use-ai-text';
import { useSave, type AiValues } from './use-ai-values';

export interface RoleSheetProps {
  ai: AiServices;
  role: Role;
  state: AiState;
  device: AiDevice;
  values: AiValues;
  lists: ModelLists;
  /** The connection that has just been made. */
  fresh: string | null;
  steps: ConnectionSteps;
  onAdd: () => void;
  onDone: () => void;
}

export function RoleSheet(props: RoleSheetProps) {
  const { ai, role, state, device, values, lists, fresh, onAdd } = props;
  const { t } = useTranslation('ai');
  const text = useAiText();
  const load = useBrowserLoad(ai);
  const [picked, setPicked] = useState<string | null>(null);
  const current = state.roles[role];
  const places = placeChoices({ connections: state.connections, rows: device.rows, hasBrowserModel: device.browser.langs.length > 0 });
  const start = fresh ?? current?.connectionId ?? null;
  const place = places.find(({ key }) => key === picked) ?? places.find(({ connection }) => connection?.id === start) ?? places[0] ?? null;

  const freshOne = state.connections.find(({ id }) => id === fresh);
  const freshCount = fresh === null ? undefined : lists.of(fresh)?.length;

  const linesOf = ({ key, connection, files }: PlaceChoice): string[] => {
    if (files !== null) return files.map(({ id }) => modelName({ ref: { model: id }, place: 'device', info: null }));
    if (key === 'browser' || connection === null) return [text.browser(browserState({ isHere: connection !== null, load }), device.browser.langs)];
    return [text.words(stateLine(connection, text.state).words)];
  };

  const modelsAt = (one: PlaceChoice): ReactNode => {
    const { key, connection } = one;
    const models = <PlaceModels key={key} {...props} place={one} />;
    if (key !== 'browser') return models;
    return (
      <>
        <BrowserLacks device={device} values={values} />
        {connection === null ? <BrowserGet ai={ai} device={device} values={values} /> : models}
      </>
    );
  };

  return (
    <>
      {freshOne !== undefined && freshCount !== undefined && <Done>{t('local.found', { name: text.connection(freshOne), count: freshCount })}</Done>}
      <PickHead>{t('pick.connection')}</PickHead>
      {places.length > 0 && (
        <div className="border-t">
          {places.map((one) => (
            <RadioRow key={one.key} group="where" title={titleOf(one, text)} lines={linesOf(one)} isOn={one === place} onPick={() => setPicked(one.key)} />
          ))}
        </div>
      )}
      <TextButton onClick={onAdd}>
        <Plus aria-hidden="true" />
        {t('connections.add')}
      </TextButton>
      {place !== null && modelsAt(place)}
    </>
  );
}

function titleOf({ key, connection }: PlaceChoice, text: ReturnType<typeof useAiText>): string {
  if (connection !== null) return text.connection(connection);
  const place = key === 'device' ? 'device' : 'browser';
  return text.connection({ provider: place, place, baseUrl: null, label: '' });
}

function PlaceModels(props: RoleSheetProps & { place: PlaceChoice }) {
  const { lists, place, onDone } = props;
  const { t } = useTranslation('ai');
  const [isReading, setIsReading] = useState(false);
  const { connection, files } = place;
  const models: readonly ListedModel[] | null = files ?? (connection === null ? null : lists.of(connection.id));

  const read = useEffectEvent(async (): Promise<void> => {
    if (models !== null || connection === null) return;
    setIsReading(true);
    try {
      await lists.check(connection.id);
    } catch (cause) {
      reportError(cause, { operation: 'read-models' });
    }
    setIsReading(false);
  });
  useEffect(() => void read(), []);

  if (models === null && isReading) return <output className="mt-6 block text-sm text-muted-foreground">{t('pick.reading')}</output>;
  if (models === null) return connection === null ? null : <PlaceFault {...props} connection={connection} />;
  return <Choose {...props} models={models} onDone={onDone} />;
}

/** The place does not tell its models. Its sentence stands in the list above, so here is only what to do. */
function PlaceFault({ ai, lists, steps, connection }: RoleSheetProps & { connection: ConnectionView }) {
  const text = useAiText();
  const { busy, act } = useConnectionActs({ connections: ai.connections, lists, connection, testModel: null, steps });
  const { actions } = stateLine(connection, text.state);
  const own = actions.filter((action) => action !== 'disconnect' && action !== 'test');
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-5">
      <StateButtons connection={connection} actions={own} busy={busy} onAct={act} />
    </div>
  );
}

function Choose({ ai, role, state, values, place, models, onDone }: RoleSheetProps & { place: PlaceChoice; models: readonly ListedModel[] }) {
  const { t } = useTranslation('ai');
  const { kv } = useStore();
  const text = useAiText();
  const save = useSave();
  const [picked, setPicked] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [typed, setTyped] = useState('');
  const [capable, setCapable] = useState<boolean | null>(null);
  const { connection } = place;
  const { lang } = values;
  const at: Pick<Connection, 'provider' | 'baseUrl' | 'label' | 'place'> = connection ?? { provider: 'device', place: 'device', baseUrl: null, label: '' };
  const current = state.roles[role];

  const options = modelOptions({ role, place: at.place, models, lang, infoOf: ai.infoOf });
  const byHand = typed.trim();
  const chosen = byHand === '' ? (picked ?? firstChoice(options, { current, place })) : knownOrNull(models, byHand);
  const option = options.find(({ model }) => model.id === chosen) ?? null;
  const cls = connection === null || chosen === null ? undefined : values.classOf(connection.id, chosen);
  const isCapable = capable ?? cls === 'capable';
  const canBeCapable = option !== null && mayBeCapable({ option, place: at.place });
  const hint = chosen === null ? null : courseHint(role, { model: chosen, place: at.place, roles: state.roles, connections: state.connections });

  const linesOf = ({ model, isTested }: ModelOption): string[] => {
    const price = text.price(role, { model, connection: at });
    if (role !== 'tutor' && isTested) return [price];
    if (role !== 'tutor') return [t('tutor:info.none'), price];
    return [text.tested({ model: model.id, place: at.place, cls: undefined, lang, infoOf: ai.infoOf }), price];
  };

  async function use(model: string): Promise<void> {
    const { id: connectionId } = connection ?? (await deviceConnection(ai.connections));
    if (at.place === 'device') await keepChosenFile(kv, model);
    if (canBeCapable) await keepClass(kv, { key: modelKey(connectionId, model), isCapable });
    await ai.connections.setRole(role, { connectionId, model });
    onDone();
  }

  return (
    <>
      {options.length === 0 && <p className="mt-6 text-sm">{t('pick.noModels')}</p>}
      <ModelList
        options={options}
        chosen={chosen}
        filter={filter}
        onFilter={setFilter}
        linesOf={linesOf}
        onPick={(model) => {
          setPicked(model);
          setTyped('');
          setCapable(null);
        }}
      />
      {at.place !== 'device' && at.place !== 'browser' && (
        <TypedModel provider={text.connection(at)} models={models} typed={typed} onType={setTyped} />
      )}
      {byHand !== '' && option !== null && <p className="mt-2 text-sm text-muted-foreground">{linesOf(option).join(' ')}</p>}
      {canBeCapable && <SwitchRow label={t('pick.capable')} hint={t('pick.capableHint')} checked={isCapable} onChange={setCapable} />}
      {hint !== null && (
        <div className={cn('py-3', canBeCapable ? 'border-b' : 'mt-3 border-y')}>
          <Warn>{hint.kind === 'same-model' ? t('role.sameModel') : t('role.sameFamily', { family: hint.family })}</Warn>
        </div>
      )}
      <WideButton className="mt-4" disabled={chosen === null} onClick={() => chosen !== null && void save(() => use(chosen))}>
        {t('pick.use')}
      </WideButton>
      {current !== null && (
        <div className="mt-1 text-center">
          <TextButton
            onClick={() =>
              void save(async () => {
                await ai.connections.setRole(role, null);
                onDone();
              })
            }
          >
            {t('pick.empty')}
          </TextButton>
        </div>
      )}
    </>
  );
}

function knownOrNull(models: readonly ListedModel[], typed: string): string | null {
  return isKnownId(models, typed) ? typed : null;
}
