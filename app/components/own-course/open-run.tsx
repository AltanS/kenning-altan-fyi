/** A run is not finished, and the learner came for a new one. */
import { useTranslation } from 'react-i18next';
import { PencilLine } from 'lucide-react';

import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import { readyParts } from '#app/lib/own-course/part-line-of';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import { MAIN_BUTTON } from './buttons';
import { Notice } from './notice';

export function OpenRun({ run, onGoOn, onRemove }: { run: RunView; onGoOn: () => void; onRemove: () => void }) {
  const { t } = useTranslation('own');
  return (
    <div className="mt-6">
      <Notice icon={PencilLine} tone="target" title={t('openRun', { title: run.plan?.title ?? run.wish.request })} body={[t('openRunBody', { done: readyParts(run) })]}>
        <Button type="button" className={MAIN_BUTTON} onClick={onGoOn}>
          {t('openRunGo')}
        </Button>
        <TextButton onClick={onRemove}>{t('openRunNew')}</TextButton>
      </Notice>
    </div>
  );
}
