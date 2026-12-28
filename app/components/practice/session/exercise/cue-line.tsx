import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { Target } from '../../text/target-text';

/** "The word: yemek", under a sentence with a blank. */
export function CueLine({ cue, isLetter = false, lang }: { cue: string; isLetter?: boolean; lang: Lang }) {
  const { t } = useTranslation('session');
  return (
    <p className="mt-1.5 text-sm text-muted-foreground">
      {t(isLetter ? 'cueLetter' : 'cueWord')}{' '}
      <Target lang={lang} className="font-semibold text-foreground">
        {cue}
      </Target>
    </p>
  );
}
