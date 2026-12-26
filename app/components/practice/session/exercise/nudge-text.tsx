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

/** A second look, not a verdict. The next answer counts, and the text says so where that matters. */
export function NudgeText({ reason, lang, explainIn }: NudgeTextProps) {
  const { t } = useTranslation('session');
  if (reason instanceof Object) {
    return (
      <p lang={explainIn} className="mt-2 text-sm font-medium">
        <ExplainText text={reason.says[explainIn]} lang={lang} />
      </p>
    );
  }
  return <p className="mt-2 text-sm font-medium">{t(`nudge.${reason}`, { articles: ARTICLES[lang] })}</p>;
}
