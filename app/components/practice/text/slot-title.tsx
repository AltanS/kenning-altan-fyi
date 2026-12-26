import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { slotName } from './slot-label';
import { Target } from './target-text';

/** The name of a form on the page. Its pronoun is a word of the learned language and is read out as one. */
export function SlotTitle({ slot, lang }: { slot: string; lang: Lang }) {
  const { t } = useTranslation('session');
  const { pronoun, rest } = slotName({ slot, lang, t });
  return (
    <>
      {pronoun !== '' && <Target lang={lang}>{pronoun}</Target>}
      {rest}
    </>
  );
}
