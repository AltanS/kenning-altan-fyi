import { RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { Pill } from '../ui/pill';
import type { Task } from './task';
import { taskIcon } from './task-icon';
import { taskText } from './task-text';

export interface TaskHeadProps {
  task: Task;
  lang: Lang;
  isRepeat?: boolean;
  /** Why the line is here, or how far the learner is. */
  from: string | null;
}

/** What to do, in the colour of the learned language, and quietly beside it where the line is from. */
export function TaskHead({ task, lang, isRepeat = false, from }: TaskHeadProps) {
  const { t, i18n } = useTranslation('session');
  const isRule = task.kind === 'rule' || task.kind === 'topic';
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b pb-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Pill tone={isRule ? 'hint' : 'target'} icon={taskIcon(task)} className="px-3 py-1 text-sm">
          {taskText(task, { lang, uiLanguage: i18n.language, t })}
        </Pill>
        {isRepeat && (
          <Pill tone="neutral" icon={RotateCcw} className="border-dashed border-border-strong py-1 text-sm">
            {t('again')}
          </Pill>
        )}
      </div>
      {from !== null && <span className="text-[0.8125rem] text-muted-foreground tabular-nums">{from}</span>}
    </div>
  );
}
