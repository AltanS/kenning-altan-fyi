import type { ReactNode } from 'react';
import { Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import { languageName } from '../../text/language-name';
import { Pill } from '../../ui/pill';
import { TONE_BOX } from '../../ui/tones';

export interface AnswerStageProps {
  lang: Lang;
  /** What the pill says. Without it: "Your Turkish answer". */
  label?: string;
  /** At the right of the pill, while there is something to do. */
  cue?: ReactNode;
  children: ReactNode;
}

/** Where the learned language stands. Its blue ground is the same in every kind of exercise. */
export function AnswerStage({ lang, label, cue, children }: AnswerStageProps) {
  const { t, i18n } = useTranslation('session');
  return (
    <div className={cn('mt-4 rounded-xl p-3.5 sm:p-5', TONE_BOX.target)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <Pill tone="target" icon={Languages} className="bg-card">
          {label ?? t('yourAnswer', { language: languageName(lang, i18n.language) })}
        </Pill>
        {cue !== undefined && <span className="text-xs font-semibold text-target">{cue}</span>}
      </div>
      {children}
    </div>
  );
}
