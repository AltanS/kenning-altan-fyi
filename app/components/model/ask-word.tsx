import { useTranslation } from 'react-i18next';

import { Fill, SLOT } from '#app/components/practice/text/fill';
import type { Lang } from '#app/lib/lang';

export interface AskWordProps {
  textKey: 'ask.labelWord' | 'page.lookUp';
  word: string;
  lang: Lang;
}

/** A sentence about one word. The word carries its language, so that a screen reader says it right. */
export function AskWord({ textKey, word, lang }: AskWordProps) {
  const { t } = useTranslation('tutor');
  return (
    <Fill text={t(textKey, { word: SLOT })}>
      <span lang={lang}>{word}</span>
    </Fill>
  );
}
