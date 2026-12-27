/** The two questions about a model file: remove it, and which one goes when a third one comes. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#app/components/ui/alert-dialog';
import type { DeviceModel } from '#app/lib/ai/lm/device-models';
import { deviceModelName } from '#app/lib/ai/model/names';
import { RadioRow } from './ai-parts';
import { useAiText } from './use-ai-text';

export function RemoveFileDialog({ model, onClose, onRemove }: { model: DeviceModel; onClose: () => void; onRemove: () => void }) {
  const { t } = useTranslation('ai');
  const text = useAiText();
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('explain:settingsRemoveTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('explain:settingsRemoveBody', { size: text.size(model.bytes) })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11">{t('disconnect.keep')}</AlertDialogCancel>
          <AlertDialogAction className="h-11 bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive/60" onClick={onRemove}>
            {t('action.remove')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function GoesList({ files, chosen, onPick }: { files: readonly DeviceModel[]; chosen: string; onPick: (packId: string) => void }) {
  const text = useAiText();
  return (
    <div className="border-t">
      {files.map(({ packId, family, bytes }) => (
        <RadioRow key={packId} group="goes" title={deviceModelName(family)} lines={[text.size(bytes)]} isOn={packId === chosen} onPick={() => onPick(packId)} />
      ))}
    </div>
  );
}

export interface GoesDialogProps {
  wanted: DeviceModel;
  /** The files that are here. One of them goes. */
  files: readonly DeviceModel[];
  onClose: () => void;
  onReplace: (old: DeviceModel) => void;
}

export function GoesDialog({ wanted, files, onClose, onReplace }: GoesDialogProps) {
  const { t } = useTranslation('ai');
  const [chosen, setChosen] = useState(files[0]?.packId ?? '');
  const model = deviceModelName(wanted.family);
  const old = files.find(({ packId }) => packId === chosen);
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('device.goes')}</AlertDialogTitle>
          <AlertDialogDescription>{t('device.goesBody', { model })}</AlertDialogDescription>
        </AlertDialogHeader>
        <GoesList files={files} chosen={chosen} onPick={setChosen} />
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11">{t('disconnect.keep')}</AlertDialogCancel>
          <AlertDialogAction className="h-auto min-h-11 px-4 py-2 whitespace-normal" disabled={old === undefined} onClick={() => old !== undefined && onReplace(old)}>
            {t('device.goesAction', { model })}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
