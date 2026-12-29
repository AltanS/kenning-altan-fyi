/**
 * How the switcher of the learned language looks while it is closed. The select comes after the first text
 * (`late-part.ts`), so its place and the select itself share this, and nothing moves when it arrives.
 */
import { useTranslation } from 'react-i18next';
import { Languages } from 'lucide-react';

import { languageName } from '#app/lib/dictionary/languages';
import type { Lang } from '#app/lib/lang';

/** The closed control. The height stands twice, because the select sets its own through `data-size`. */
export const SWITCHER_BOX =
  'flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-border bg-card px-2.5 text-sm text-card-foreground shadow-xs outline-none transition-colors hover:border-border-strong focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[size=default]:h-10 pointer-coarse:h-11 pointer-coarse:data-[size=default]:h-11 dark:bg-card dark:hover:bg-card';

/** The code and the name of one language, in the closed control and in every row of the list. */
export function LangFace({ lang }: { lang: Lang }) {
  const { i18n } = useTranslation();
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span
        aria-hidden="true"
        className="inline-flex h-5 w-7 shrink-0 items-center justify-center rounded-md border border-target-border bg-target-subtle font-mono text-[0.6875rem] font-bold text-target uppercase"
      >
        {lang}
      </span>
      <span className="truncate font-medium">{languageName(lang, i18n.language)}</span>
    </span>
  );
}

/** Before there is a choice. While the store has not answered it asks for none, because there may be one. */
export function NoLangFace({ isKnown }: { isKnown: boolean }) {
  const { t } = useTranslation();
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Languages className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {isKnown && <span className="truncate font-medium">{t('learning.choose')}</span>}
    </span>
  );
}
