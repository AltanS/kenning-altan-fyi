/** The model files of this device: the one that is here, the one that comes, and the ones to try. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { removeFile } from '#app/components/model/device-files';
import { QuietButton } from '#app/components/model/quiet-button';
import type { DeviceModel } from '#app/lib/ai/lm/device-models';
import { useStore } from '#app/lib/store/use-live';
import { deviceModelName } from '#app/lib/ai/model/names';
import { FAULT_KEYS, mustMakeRoom, type DeviceRow, type OfferKind } from './ai-device-model';
import { GoesDialog, RemoveFileDialog } from './ai-device-dialogs';
import { RowView } from './ai-connection-row';
import { Bar } from './ai-parts';
import type { AiServices } from './ai-services';
import type { AiDevice } from './use-ai-device';
import { useAiText } from './use-ai-text';
import { useSave } from './use-ai-values';

export interface DeviceRowActions {
  onGet: (model: DeviceModel) => void;
  onRemove: (model: DeviceModel) => void;
  onPause: () => void;
  onGoOn: () => void;
  /** After it was stopped. */
  onStartAgain: (model: DeviceModel) => void;
}

const OFFER_COPY = {
  first: { body: 'device.offer', note: null },
  bigger: { body: 'device.biggerBody', note: null },
  'try-memory': { body: 'device.biggerBody', note: 'device.tryMemory' },
  'try-phone': { body: 'device.offer', note: 'device.tryPhone' },
} as const satisfies Record<OfferKind, { body: string; note: string | null }>;

type RowOf<K extends DeviceRow['kind']> = Extract<DeviceRow, { kind: K }>;

function ArrivingRow({ row, onPause, onGoOn, onRemove }: { row: RowOf<'arriving'> } & Pick<DeviceRowActions, 'onPause' | 'onGoOn' | 'onRemove'>) {
  const { t } = useTranslation('ai');
  const text = useAiText();
  const { model, doneBytes, totalBytes, isPaused, fault } = row;
  const name = deviceModelName(model.family);
  const values = { done: text.size(doneBytes), size: text.size(totalBytes) };
  const state = (): string => {
    if (fault !== null) return t(FAULT_KEYS[fault], values);
    return isPaused ? t('explain:settingsPaused', values) : t('device.loading', values);
  };
  return (
    <RowView name={name} state={state()} isWarning={fault !== null} more={<Bar done={doneBytes} total={totalBytes} label={name} />}>
      {isPaused ? <QuietButton onClick={onGoOn}>{t('explain:settingsResume')}</QuietButton> : <QuietButton onClick={onPause}>{t('explain:settingsPause')}</QuietButton>}
      {isPaused && <QuietButton onClick={() => onRemove(model)}>{t('action.remove')}</QuietButton>}
    </RowView>
  );
}

function OfferRow({ row, onGet }: { row: RowOf<'offer'> } & Pick<DeviceRowActions, 'onGet'>) {
  const { t } = useTranslation('ai');
  const text = useAiText();
  const { body, note } = OFFER_COPY[row.offer];
  const size = text.size(row.model.bytes);
  return (
    <RowView name={deviceModelName(row.model.family)} state={t(body, { size })} more={note !== null && <p className="mt-1 text-sm">{t(note)}</p>}>
      <QuietButton onClick={() => onGet(row.model)}>{t('action.get', { size })}</QuietButton>
    </RowView>
  );
}

function HereRow({ row, onGet, onRemove }: { row: RowOf<'here'> } & Pick<DeviceRowActions, 'onGet' | 'onRemove'>) {
  const { t } = useTranslation('ai');
  const text = useAiText();
  const { model, newer } = row;
  return (
    <RowView
      name={deviceModelName(model.family)}
      state={t('device.ready', { size: text.size(model.bytes) })}
      isReady
      more={newer !== null && <p className="mt-1 text-sm">{t('device.newer', { size: text.size(newer.bytes) }) + ' ' + t('device.replaces')}</p>}
    >
      {newer !== null && <QuietButton onClick={() => onGet(newer)}>{t('device.newerGet')}</QuietButton>}
      <QuietButton onClick={() => onRemove(model)}>{t('action.remove')}</QuietButton>
    </RowView>
  );
}

export function DeviceRowView({ row, ...actions }: { row: DeviceRow } & DeviceRowActions) {
  const { t } = useTranslation('ai');
  switch (row.kind) {
    case 'here':
      return <HereRow row={row} {...actions} />;
    case 'arriving':
      return <ArrivingRow row={row} {...actions} />;
    case 'offer':
      return <OfferRow row={row} {...actions} />;
    case 'elsewhere':
      return <RowView name={deviceModelName(row.model.family)} state={t('explain:settingsOtherTab')} />;
    case 'stopped':
      return (
        <RowView name={deviceModelName(row.model.family)} state={t('device.stopped')} isWarning>
          <QuietButton onClick={() => actions.onStartAgain(row.model)}>{t('device.startAgain')}</QuietButton>
          <QuietButton onClick={() => actions.onRemove(row.model)}>{t('action.remove')}</QuietButton>
        </RowView>
      );
  }
}

/** The rows to draw. The row of an old file has the button for the new one, so the new one gets no second row. */
function withoutRepeats(rows: readonly DeviceRow[]): DeviceRow[] {
  const inARow = new Set(rows.flatMap((row) => (row.kind === 'here' && row.newer !== null ? [row.newer.packId] : [])));
  return rows.filter((row) => row.kind !== 'offer' || !inARow.has(row.model.packId));
}

type Question = { kind: 'remove'; model: DeviceModel } | { kind: 'goes'; wanted: DeviceModel };

export function DeviceRows({ ai, device }: { ai: AiServices; device: AiDevice }) {
  const { kv } = useStore();
  const save = useSave();
  const [question, setQuestion] = useState<Question | null>(null);
  const { download, connections } = ai;
  const { rows, refresh } = device;

  async function remove(model: DeviceModel): Promise<void> {
    download.forget(model.packId);
    await ai.stopDeviceModel();
    await removeFile({ connections, packs: ai.getPacks() }, model);
    await refresh();
  }

  function get(model: DeviceModel): void {
    if (mustMakeRoom(rows, model).length > 0) return setQuestion({ kind: 'goes', wanted: model });
    void download.start(model.packId);
  }

  async function startAgain({ packId }: DeviceModel): Promise<void> {
    const { chosen = null, failed = [] } = (await kv.get('aiDeviceModel')) ?? {};
    await kv.set('aiDeviceModel', { chosen, failed: failed.filter((one) => one !== packId) });
  }

  return (
    <>
      {withoutRepeats(rows).map((row) => (
        <DeviceRowView
          key={row.model.packId}
          row={row}
          onGet={get}
          onRemove={(model) => setQuestion({ kind: 'remove', model })}
          onPause={download.pause}
          onGoOn={() => void download.start(row.model.packId)}
          onStartAgain={(model) => void save(() => startAgain(model))}
        />
      ))}
      {question?.kind === 'remove' && (
        <RemoveFileDialog
          model={question.model}
          onClose={() => setQuestion(null)}
          onRemove={() => {
            setQuestion(null);
            void save(() => remove(question.model));
          }}
        />
      )}
      {question?.kind === 'goes' && (
        <GoesDialog
          wanted={question.wanted}
          files={mustMakeRoom(rows, question.wanted)}
          onClose={() => setQuestion(null)}
          onReplace={(old) => {
            setQuestion(null);
            void save(async () => {
              await remove(old);
              void download.start(question.wanted.packId);
            });
          }}
        />
      )}
    </>
  );
}
