/** A few words with a meaning, such as the language of a course or where it stands. */
import type { ReactNode } from 'react';
import { Languages, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { languageName } from '#app/components/practice/text/language-name';
import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import { BOX, INK, type Tone } from './tones';

export interface PillProps {
  tone: Tone;
  /** Without one the words alone have to say it. */
  icon?: LucideIcon;
  className?: string;
  children: ReactNode;
}

/** Long words, such as the name of a model, take a second line and are not cut. */
export function Pill({ tone, icon: Icon, className, children }: PillProps) {
  return (
    <span className={cn('inline-flex max-w-full items-center gap-1.5 rounded-2xl px-2.5 py-0.5 text-xs font-medium tabular-nums', BOX[tone], INK[tone], className)}>
      {Icon !== undefined && <Icon aria-hidden="true" className="size-3.5 shrink-0" />}
      <span className="min-w-0 break-words">{children}</span>
    </span>
  );
}

/** The language that is learned. It looks the same wherever a course is named. */
export function LangPill({ lang }: { lang: Lang }) {
  const { i18n } = useTranslation();
  return (
    <Pill tone="target" icon={Languages}>
      {languageName(lang, i18n.language)}
    </Pill>
  );
}
