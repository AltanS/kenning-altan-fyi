import type { ReactNode } from 'react';
import { ScanSearch } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { ExplainLang, Lang } from '#app/lib/lang';
import type { NudgeReason } from '#app/lib/tutor/types';
import { ExplainText } from '../../text/explain-text';

const ARTICLES = { en: '', tr: '', de: 'der, die, das', es: 'el, la' } as const satisfies Record<Lang, string>;

export interface NudgeTextProps {
  reason: NudgeReason;
  lang: Lang;
  /** The language a course writes its own texts in. */
  explainIn: ExplainLang;
}

/** Not a verdict, so it has neither the green of a right answer nor the dashes of a miss. */
function NudgeBox({ lang, children }: { lang?: ExplainLang; children: ReactNode }) {
  return (
    <p
      lang={lang}
      className="mt-4 flex items-start gap-2.5 rounded-xl border border-border-strong bg-surface-subtle p-3.5 text-[0.9375rem] font-medium"
    >
      <ScanSearch aria-hidden="true" className="mt-0.5 size-4.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** A second look, not a verdict. The next answer counts, and the text says so where that matters. */
export function NudgeText({ reason, lang, explainIn }: NudgeTextProps) {
  const { t } = useTranslation('session');
  if (reason instanceof Object) {
    return (
      <NudgeBox lang={explainIn}>
        <ExplainText text={reason.says[explainIn]} lang={lang} />
      </NudgeBox>
    );
  }
  return <NudgeBox>{t(`nudge.${reason}`, { articles: ARTICLES[lang] })}</NudgeBox>;
}
