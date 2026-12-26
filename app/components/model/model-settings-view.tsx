import { useTranslation } from 'react-i18next';

import { SettingsSection } from '#app/components/settings/row';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '#app/components/ui/alert-dialog';
import { Button } from '#app/components/ui/button';
import type { ModelRuntime } from '#app/lib/ai/lm/client';
import { MODEL_MEMORY, type ModelRow } from './model-pack';
import { gigabytes } from './size-text';

export interface ModelSettingsViewProps {
  runtime: ModelRuntime;
  bytes: number;
  /** null when the browser does not say. */
  freeBytes: number | null;
  row: ModelRow;
  onDownload: () => void;
  onPause: () => void;
  onRemove: () => void;
}

function RemoveModel({ size, onRemove }: { size: string; onRemove: () => void }) {
  const { t } = useTranslation('explain');
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline" className="min-h-11">
          {t('settingsRemove')}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('settingsRemoveTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('settingsRemoveBody', { size })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">{t('settingsCancel')}</AlertDialogCancel>
          <AlertDialogAction asChild>
            <Button type="button" variant="destructive" className="min-h-11" onClick={onRemove}>
              {t('settingsRemove')}
            </Button>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ModelState({
  bytes,
  row,
  onDownload,
  onPause,
  onRemove,
}: Omit<ModelSettingsViewProps, 'runtime' | 'freeBytes'>) {
  const { t, i18n } = useTranslation('explain');
  const size = gigabytes(bytes, i18n.language);
  if (row.kind === 'other-tab') return <p className="text-sm">{t('settingsOtherTab')}</p>;
  if (row.kind === 'ready') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">{t('settingsReady')}</p>
        <RemoveModel size={size} onRemove={onRemove} />
      </div>
    );
  }
  if (row.kind === 'get') {
    return (
      <div>
        {row.problem !== null && (
          <p role="alert" className="mb-2 text-sm">
            {t(row.problem, { size })}
          </p>
        )}
        <Button type="button" className="min-h-11" onClick={onDownload}>
          {t('settingsGet', { size })}
        </Button>
      </div>
    );
  }
  const numbers = { done: gigabytes(row.done, i18n.language), size: gigabytes(row.total, i18n.language) };
  const isRunning = row.kind === 'downloading';
  return (
    <div>
      <progress
        aria-label={t('settingsTitle')}
        value={row.done}
        max={row.total}
        className="block h-1.5 w-full appearance-none overflow-hidden rounded-full border-0 bg-accent [&::-moz-progress-bar]:bg-brand-ink [&::-webkit-progress-bar]:bg-accent [&::-webkit-progress-value]:bg-brand-ink"
      />
      <p className="mt-2 text-sm text-muted-foreground tabular-nums">
        {isRunning ? t('settingsDownloading', numbers) : t('settingsPaused', numbers)}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={isRunning ? onPause : onDownload}>
          {isRunning ? t('settingsPause') : t('settingsResume')}
        </Button>
        {/* Half of the file can be 2 GB, and nothing else would give that room back. */}
        {!isRunning && <RemoveModel size={numbers.done} onRemove={onRemove} />}
      </div>
    </div>
  );
}

export function ModelSettingsView(props: ModelSettingsViewProps) {
  const { runtime, bytes, freeBytes } = props;
  const { t, i18n } = useTranslation('explain');
  return (
    <SettingsSection id="ai" title={t('settingsTitle')}>
      <p className="mt-1 text-sm text-muted-foreground">{t('settingsBody')}</p>
      <ul className="mt-3 divide-y border-y text-sm">
        <li className="py-3">{t('settingsName')}</li>
        <li className="py-3">{t('settingsSize', { size: gigabytes(bytes, i18n.language) })}</li>
        <li className="py-3">{t('settingsMemory', { memory: MODEL_MEMORY[runtime] })}</li>
        {freeBytes !== null && (
          <li className="py-3">{t('settingsFree', { free: gigabytes(freeBytes, i18n.language) })}</li>
        )}
      </ul>
      <div className="mt-4">
        <ModelState {...props} />
      </div>
    </SettingsSection>
  );
}
