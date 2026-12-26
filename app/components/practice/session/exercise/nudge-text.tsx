import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import type { NudgeReason } from '#app/lib/tutor/types';

const ARTICLES = { en: '', tr: '', de: 'der, die, das', es: 'el, la' } as const satisfies Record<Lang, string>;

/** A second look, not a verdict. The next answer counts, and the text says so where that matters. */
export function NudgeText({ reason, lang }: { reason: NudgeReason; lang: Lang }) {
  const { t, i18n } = useTranslation('session');
  const text = reason instanceof Object ? reason.says[i18n.language === 'de' ? 'de' : 'en'] : t(`nudge.${reason}`, { articles: ARTICLES[lang] });
  return <p className="mt-2 text-sm font-medium">{text}</p>;
}
